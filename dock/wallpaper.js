// Reads the wallpaper once at a small size, to tell how bright it is behind something.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const luminance = c => {
    const [r, g, b] = c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Whether white text is easier to read than black on this colour.
export const lightText = under => {
    const l = luminance(under);
    return 1.05 / (l + 0.05) >= (l + 0.05) / 0.055;
};

export class Wallpaper {
    // "changed" is called every time a wallpaper has been read.
    constructor(changed) {
        this._changed = changed;
        this._cancel = new Gio.Cancellable();
        this._bg = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._ui = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._bgId = this._bg.connect('changed', () => this._read());
        this._uiId = this._ui.connect('changed::color-scheme', () => this._read());
        this._read();
    }

    _read() {
        this._cancel.cancel();
        const cancel = this._cancel = new Gio.Cancellable();
        const dark = this._ui.get_string('color-scheme') === 'prefer-dark';
        const uri = this._bg.get_string(dark ? 'picture-uri-dark' : 'picture-uri') || this._bg.get_string('picture-uri');
        const done = image => {
            if (cancel.is_cancelled())
                return;
            this._image = image;
            this._changed();
        };
        if (!uri || this._bg.get_string('picture-options') === 'none') {
            // Later, so that whoever asked has finished starting up.
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => (done(null), GLib.SOURCE_REMOVE));
            return;
        }
        Gio.File.new_for_uri(uri).read_async(GLib.PRIORITY_DEFAULT, cancel, (f, res) => {
            try {
                GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(f.read_finish(res), 240, 240, true, cancel, (_, r) => {
                    let image = null;
                    try {
                        const p = GdkPixbuf.Pixbuf.new_from_stream_finish(r);
                        image = {W: p.get_width(), H: p.get_height(), data: p.get_pixels(), stride: p.get_rowstride(), n: p.get_n_channels()};
                    } catch { }
                    done(image);
                });
            } catch {
                done(null);
            }
        });
    }

    // Average colour of the wallpaper in an area of the screen.
    average(left, top, w, h) {
        if (!this._image) {
            const hex = this._bg.get_string('primary-color').match(/^#(..)(..)(..)$/);
            return hex ? hex.slice(1).map(v => parseInt(v, 16)) : [20, 22, 26];
        }
        const {W, H, data, stride, n} = this._image, {monitors, primaryMonitor} = Main.layoutManager;
        const cx = left + w / 2, cy = top + h / 2;
        const m = monitors.find(o => cx >= o.x && cx < o.x + o.width && cy >= o.y && cy < o.y + o.height) ?? primaryMonitor;
        const scale = Math.max(m.width / W, m.height / H); // "zoom": fills the screen, centred
        const x = left - m.x + (W * scale - m.width) / 2, y = top - m.y + (H * scale - m.height) / 2;
        const limit = (v, max) => Math.max(0, Math.min(max, Math.floor(v)));
        const sum = [0, 0, 0];
        let count = 0;
        for (let j = limit(y / scale, H - 1); j <= limit((y + h) / scale, H - 1); j++) {
            for (let i = limit(x / scale, W - 1); i <= limit((x + w) / scale, W - 1); i++) {
                for (let c = 0; c < 3; c++)
                    sum[c] += data[j * stride + i * n + c];
                count++;
            }
        }
        return sum.map(v => v / count);
    }

    destroy() {
        this._cancel.cancel();
        this._bg.disconnect(this._bgId);
        this._ui.disconnect(this._uiId);
    }
}
