// The equalizer inside the player: live bars, and sliders that change the sound.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {css} from './widget-base.js';

const BARS = 20, LIMIT = 12;
const BANDS = ['Bass', 'Low', 'Mid', 'High', 'Treble'];
const PRESETS = {Flat: [0, 0, 0, 0, 0], Bass: [8, 4, 0, 0, 1], Vocal: [-4, -1, 4, 3, 0]};

const same = (a, b) => a.every((v, i) => v === b[i]);
const flat = gains => gains.every(v => v === 0);

// The chosen sound. Kept for the whole session, so redrawing widgets never interrupts music.
class Sound {
    constructor(dir) {
        this._script = dir.get_child('eq.py').get_path();
        this._file = Gio.File.new_build_filenamev([GLib.get_user_config_dir(), 'desktop-redesign', 'eq.json']);
        this.gains = [...PRESETS.Flat];
        this.failed = false;
        this.changed = null;
        try {
            const saved = JSON.parse(new TextDecoder().decode(this._file.load_contents(null)[1]));
            if (Array.isArray(saved) && saved.length === BANDS.length && saved.every(Number.isFinite))
                this.gains = saved.map(v => Math.max(-LIMIT, Math.min(LIMIT, v)));
        } catch { }
    }

    resume() {
        if (!this._on && !flat(this.gains))
            this._run(['apply', ...this.gains.map(String)]);
        this._on = true;
    }

    suspend() {
        if (this._on || (this._on === undefined && !flat(this.gains)))
            this._run(['off']);
        this._on = false;
    }

    // "done" is false while a slider is still being dragged.
    set(gains, done) {
        this.gains = gains;
        this._run(done && flat(gains) ? ['off'] : ['apply', ...gains.map(String)]);
        if (done) {
            try {
                this._file.replace_contents(new TextEncoder().encode(`${JSON.stringify(gains)}\n`),
                    null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            } catch (e) {
                console.error('macdock: could not save the equalizer', e.message);
            }
        }
    }

    // One change at a time; while one is running only the newest is kept.
    _run(args) {
        if (this._busy) {
            this._next = args;
            return;
        }
        this._busy = true;
        const finished = ok => {
            this._busy = false;
            this.failed = !ok;
            this.changed?.();
            const next = this._next;
            this._next = null;
            if (next)
                this._run(next);
        };
        try {
            Gio.Subprocess.new(['/usr/bin/python3', this._script, ...args], Gio.SubprocessFlags.STDERR_SILENCE)
                .wait_check_async(null, (p, res) => {
                    let ok = false;
                    try {
                        ok = p.wait_check_finish(res);
                    } catch (e) {
                        console.warn('macdock: equalizer', e.message);
                    }
                    finished(ok);
                });
        } catch (e) {
            console.warn('macdock: equalizer', e.message);
            finished(false);
        }
    }
}

let sound = null;
export const getSound = dir => (sound ??= new Sound(dir));

const setInk = (cr, c, a = 1) => cr.setSourceRGBA(c[0] / 255, c[1] / 255, c[2] / 255, a);

// Bars that follow the sound. Listening only happens between start() and stop().
export class LiveBars {
    constructor(host) {
        this._dir = host.dir;
        this.levels = new Array(BARS).fill(0);
        this.actor = new St.DrawingArea({x_expand: true, y_expand: true});
        this.actor.connect('repaint', () => this._draw());
    }

    start() {
        if (this.process)
            return;
        try {
            const process = Gio.Subprocess.new(['/usr/bin/python3', this._dir.get_child('levels.py').get_path()],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            this.process = process;
            const lines = new Gio.DataInputStream({base_stream: process.get_stdout_pipe()});
            const read = () => lines.read_line_async(GLib.PRIORITY_DEFAULT, null, (stream, res) => {
                let line = null;
                try {
                    [line] = stream.read_line_finish_utf8(res);
                } catch { }
                if (this.process !== process)
                    return;
                if (line === null) {
                    this.process = null; // ended by itself; the next check starts it again
                    return;
                }
                this.setLevels(line.split(' ').map(Number));
                read();
            });
            read();
        } catch (e) {
            console.error('macdock: equalizer', e.message);
        }
    }

    stop() {
        const process = this.process;
        this.process = null;
        process?.force_exit();
        if (this.levels.some(v => v))
            this.setLevels(new Array(BARS).fill(0), true);
    }

    setLevels(levels, now = false) {
        if (levels.length !== BARS || levels.some(v => !Number.isFinite(v)))
            return;
        // Rise at once, fall gently.
        const next = levels.map((v, i) => now ? v : Math.max(v, this.levels[i] - 7));
        if (same(next, this.levels))
            return;
        this.levels = next;
        this.actor.queue_repaint();
    }

    paint(colors) {
        this._colors = colors;
        this.actor.queue_repaint();
    }

    _draw() {
        const cr = this.actor.get_context(), [w, h] = this.actor.get_surface_size();
        if (!this._colors) {
            cr.$dispose();
            return;
        }
        const {text, accent} = this._colors, step = w / BARS, bar = step * 0.56;
        cr.setLineCap(1);
        cr.setLineWidth(bar);
        this.levels.forEach((level, i) => {
            const loud = Math.max(0, (level - 50) / 50); // loud bars turn towards the accent colour
            setInk(cr, text.map((v, j) => v + (accent[j] - v) * loud), level ? 0.95 : 0.3);
            const x = step * (i + 0.5), size = Math.max((h - bar) * level / 100, 0.1);
            cr.moveTo(x, (h + size) / 2);
            cr.lineTo(x, (h - size) / 2);
            cr.stroke();
        });
        cr.$dispose();
    }

    destroy() {
        const process = this.process;
        this.process = null;
        process?.force_exit();
    }
}

// Presets and five sliders.
export class SoundPanel {
    constructor(host) {
        this._host = host;
        this._sound = getSound(host.dir);
        const {px} = host, V = Clutter.Orientation.VERTICAL;
        this.actor = new St.BoxLayout({orientation: V, visible: false, x_expand: true, y_expand: true});
        this._row = new St.BoxLayout({style: `spacing: ${px(6)}px;`});
        this._chips = Object.entries(PRESETS).map(([name, gains]) => {
            const chip = new St.Button({label: name, track_hover: true, can_focus: false});
            chip.connect('clicked', () => this._set([...gains], true));
            chip.connect('notify::hover', () => this._refresh());
            this._row.add_child(chip);
            return {chip, gains};
        });
        this._status = new St.Label({x_expand: true, x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER});
        this._row.add_child(this._status);
        this.sliders = new St.DrawingArea({reactive: true, x_expand: true, y_expand: true});
        this.sliders.connect('repaint', () => this._draw());
        this._names = new St.BoxLayout({x_expand: true});
        this._names.layout_manager.homogeneous = true;
        this._labels = BANDS.map(text => {
            const label = new St.Label({text, x_expand: true});
            this._names.add_child(label);
            return label;
        });
        for (const a of [this._row, this.sliders, this._names])
            this.actor.add_child(a);
        this._sound.changed = () => this._refresh();
        this._connectSliders();
    }

    _connectSliders() {
        const area = this.sliders;
        let held = false, band = 0; // while a button is held, events keep coming here
        const at = event => {
            const [x, y] = event.get_coords(), [ax, ay] = area.get_transformed_position();
            const [w, h] = area.get_transformed_size(), pad = this._host.px(10);
            const part = 1 - (y - ay - pad) / (h - 2 * pad);
            return [Math.max(0, Math.min(BANDS.length - 1, Math.floor((x - ax) / w * BANDS.length))),
                Math.max(-LIMIT, Math.min(LIMIT, Math.round((part * 2 - 1) * LIMIT)))];
        };
        const move = (value, done) => {
            const gains = [...this._sound.gains];
            gains[band] = value;
            this._active = done ? -1 : band;
            this._set(gains, done);
        };
        area.connect('button-press-event', (_, event) => {
            if (event.get_button() !== 1 || held)
                return Clutter.EVENT_STOP;
            held = true;
            const [which, value] = at(event);
            band = which;
            move(value, false);
            return Clutter.EVENT_STOP;
        });
        area.connect('motion-event', (_, event) => {
            if (held && !(event.get_state() & Clutter.ModifierType.BUTTON1_MASK)) {
                held = false; // the release went missing, so settle on the last value
                move(this._sound.gains[band], true);
            }
            if (!held)
                return Clutter.EVENT_PROPAGATE;
            const [, value] = at(event);
            if (value !== this._sound.gains[band])
                move(value, false);
            return Clutter.EVENT_STOP;
        });
        area.connect('button-release-event', (_, event) => {
            if (!held)
                return Clutter.EVENT_PROPAGATE;
            held = false;
            move(at(event)[1], true);
            return Clutter.EVENT_STOP;
        });
    }

    _set(gains, done) {
        this._sound.set(gains, done);
        this._refresh();
    }

    paint(colors) {
        this._colors = colors;
        this._refresh();
    }

    _refresh() {
        if (!this._colors)
            return;
        const {px} = this._host, {text, accent, onAccent, faint} = this._colors, {gains, failed} = this._sound;
        for (const {chip, gains: preset} of this._chips) {
            const on = same(preset, gains);
            chip.style = `font-size: ${px(11)}px; font-weight: 700; padding: ${px(4)}px ${px(12)}px; ` +
                `border-radius: ${px(12)}px; color: ${css(on ? onAccent : text, 1)}; ` +
                `background-color: ${on ? css(accent) : faint}; ${chip.hover && !on ? `border: 1px solid ${css(text, 0.4)};` : `border: 1px solid ${css(text, 0)};`}`;
        }
        this._status.text = failed ? 'Sound filter unavailable' : '';
        this._status.style = `font-size: ${px(10)}px; color: ${css(text, 0.8)};`;
        this._labels.forEach((label, i) => {
            const v = gains[i];
            label.text = i === this._active ? `${v > 0 ? '+' : ''}${v} dB` : BANDS[i];
            label.style = `font-size: ${px(10)}px; font-weight: 600; text-align: center; color: ${css(text, 0.75)};`;
        });
        this.sliders.queue_repaint();
    }

    _draw() {
        const cr = this.sliders.get_context(), [w, h] = this.sliders.get_surface_size();
        if (!this._colors) {
            cr.$dispose();
            return;
        }
        const {text, accent} = this._colors, {px} = this._host, pad = px(10), mid = h / 2;
        cr.setLineCap(1);
        setInk(cr, text, 0.12);
        cr.setLineWidth(1);
        cr.moveTo(0, mid);
        cr.lineTo(w, mid);
        cr.stroke();
        this._sound.gains.forEach((gain, i) => {
            const x = w * (i + 0.5) / BANDS.length, y = mid - gain / LIMIT * (mid - pad);
            cr.setLineWidth(px(4));
            setInk(cr, text, 0.2);
            cr.moveTo(x, pad);
            cr.lineTo(x, h - pad);
            cr.stroke();
            if (gain) {
                setInk(cr, accent);
                cr.moveTo(x, mid);
                cr.lineTo(x, y);
                cr.stroke();
            }
            setInk(cr, text);
            cr.arc(x, y, px(7), 0, 2 * Math.PI);
            cr.fill();
        });
        cr.$dispose();
    }

    destroy() {
        this._sound.changed = null;
    }
}
