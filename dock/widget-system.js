// Processor, memory and graphics. Numbers come straight from the kernel (/proc
// and /sys). widgets.js asks for a new sample every two seconds, and only while
// the widget can be seen.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {Card} from './widget-base.js';

const HISTORY = 40, HIGH = 0.85; // samples in the graph; the share that counts as "nearly full"
const V = Clutter.Orientation.VERTICAL, MIDDLE = Clutter.ActorAlign.CENTER, END = Clutter.ActorAlign.END;

const decode = bytes => new TextDecoder().decode(bytes);
export const read = path => {
    try {
        return decode(GLib.file_get_contents(path)[1]).trim();
    } catch {
        return null;
    }
};
const list = path => {
    const names = [];
    try {
        const dir = GLib.Dir.open(path, 0);
        for (let n = dir.read_name(); n; n = dir.read_name())
            names.push(n);
        dir.close();
    } catch { }
    return names.sort();
};
const percent = share => `${Math.round(share * 100)}%`;
const gb = bytes => (bytes / 1e9).toFixed(1);
const clamp = v => Math.max(0, Math.min(1, v));

// ---- reading ----
// [busy, total] for the whole processor, then for each core.
export const parseStat = text => text.split('\n').filter(l => /^cpu/.test(l)).map(l => {
    const v = l.trim().split(/\s+/).slice(1, 9).map(Number), total = v.reduce((a, b) => a + b, 0);
    return [total - v[3] - v[4], total]; // idle and waiting for the disk are not busy
});
export const loads = (before, after) => after.map(([busy, total], i) => {
    const [b, t] = before[i] ?? [busy, total];
    return total > t ? clamp((busy - b) / (total - t)) : 0;
});

export const parseMemory = text => {
    const v = Object.fromEntries([...text.matchAll(/^(\w+):\s+(\d+)/gm)].map(m => [m[1], m[2] * 1024]));
    return {
        total: v.MemTotal, used: v.MemTotal - v.MemAvailable, // what apps cannot get back without closing something
        swapTotal: v.SwapTotal, swapUsed: v.SwapTotal - v.SwapFree,
    };
};

const findTemperature = () => {
    for (const n of list('/sys/class/hwmon')) {
        if (['coretemp', 'k10temp', 'zenpower'].includes(read(`/sys/class/hwmon/${n}/name`)))
            return `/sys/class/hwmon/${n}/temp1_input`;
    }
    return null;
};

const MAKERS = {i915: 'Intel', xe: 'Intel', amdgpu: 'Radeon', radeon: 'Radeon', nvidia: 'NVIDIA', nouveau: 'NVIDIA'};

class Graphics {
    static all() {
        return list('/sys/class/drm').filter(n => /^card\d+$/.test(n)).map(n => new Graphics(`/sys/class/drm/${n}`))
            .filter(g => g.name).sort((a, b) => a.name.localeCompare(b.name));
    }

    constructor(card) {
        this._device = `${card}/device`;
        try {
            this.name = MAKERS[GLib.path_get_basename(GLib.file_read_link(`${this._device}/driver`))];
        } catch { }
        // Intel has no load counter for ordinary users, only the time spent asleep.
        this._idle = [`${card}/gt/gt0/rc6_residency_ms`, `${card}/power/rc6_residency_ms`,
            `${this._device}/tile0/gt0/gtidle/idle_residency_ms`].find(p => read(p) !== null);
    }

    // Calls back with a share from 0 to 1, or a word when there is no number.
    sample(cancel, done) {
        if (this._idle) {
            const now = GLib.get_monotonic_time() / 1000, idle = Number(read(this._idle)), last = this._last;
            this._last = {now, idle};
            if (last && idle >= last.idle)
                done(clamp(1 - (idle - last.idle) / (now - last.now)));
            return;
        }
        // Reading the load restarts a graphics card's sleep timer, so first see
        // whether it is awake and in use. These two files never wake it.
        if (read(`${this._device}/power/runtime_status`) === 'suspended') {
            done('Asleep');
        } else if (read(`${this._device}/power/runtime_usage`) === '0') {
            done(0);
        } else {
            Gio.File.new_for_path(`${this._device}/gpu_busy_percent`).load_contents_async(cancel, (f, res) => {
                let value = 'On';
                try {
                    const text = decode(f.load_contents_finish(res)[1]).trim();
                    if (/^\d+$/.test(text))
                        value = clamp(text / 100);
                } catch { }
                if (!cancel.is_cancelled())
                    done(value);
            });
        }
    }
}

// ---- drawing ----
const ink = (cr, rgb, a = 1) => cr.setSourceRGBA(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, a);

// A drawing area measured in pixels at 100% size.
export function canvas(host, draw, params = {}) {
    const area = new St.DrawingArea(params);
    area.connect('repaint', () => {
        const cr = area.get_context(), [w, h] = area.get_surface_size();
        cr.scale(host.k, host.k);
        draw(cr, w / host.k, h / host.k);
        cr.$dispose();
    });
    return area;
}

export function drawRing(cr, w, h, width, share, colour, track) {
    const r = Math.min(w, h) / 2 - width / 2 - 0.5;
    cr.setLineWidth(width);
    cr.setLineCap(1); // round
    ink(cr, track, 0.18);
    cr.arc(w / 2, h / 2, r, 0, 2 * Math.PI);
    cr.stroke();
    if (share > 0) {
        ink(cr, colour);
        cr.arc(w / 2, h / 2, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * clamp(share));
        cr.stroke();
    }
}

function drawBar(cr, x, y, w, h, share, colour, track) {
    cr.setLineWidth(h);
    cr.setLineCap(1);
    const line = (from, to) => {
        cr.moveTo(from, y + h / 2);
        cr.lineTo(to, y + h / 2);
        cr.stroke();
    };
    ink(cr, track, 0.18);
    line(x + h / 2, x + w - h / 2);
    if (share > 0) {
        ink(cr, colour);
        line(x + h / 2, x + h / 2 + (w - h) * clamp(share));
    }
}

class SystemCard extends Card {
    constructor(host) {
        super(host, host.card, host.card, {orientation: V});
        this._title = new St.Label({x_expand: true});
        this._side = new St.Label();
        const head = new St.BoxLayout();
        head.add_child(this._title);
        head.add_child(this._side);
        this.actor.add_child(head);
    }

    // Turns red when nearly full.
    shade(share) {
        return share >= HIGH ? this.colors.accent : this.colors.text;
    }

    paint() {
        const {px} = this.host;
        this.actor.style = this.cardStyle(`padding: ${px(14)}px ${px(16)}px;`);
        this._title.style = this.font(13, 700);
        this._side.style = this.font(12, 600, 0.7);
    }
}

export class CpuCard extends SystemCard {
    constructor(host) {
        super(host);
        this._title.text = 'CPU';
        this._temperature = findTemperature();
        this.history = [];
        this.cores = [];
        this._big = new St.Label({text: '–', x_expand: true, y_align: MIDDLE});
        this._bars = canvas(host, (cr, w, h) => this._drawCores(cr, w, h),
            {width: host.px(52), height: host.px(32), y_align: MIDDLE});
        const row = new St.BoxLayout();
        row.add_child(this._big);
        row.add_child(this._bars);
        this._graph = canvas(host, (cr, w, h) => this._drawGraph(cr, w, h), {x_expand: true, y_expand: true});
        this.actor.add_child(row);
        this.actor.add_child(this._graph);
        this.sample();
    }

    sample() {
        const at = GLib.get_monotonic_time() / 1e6, now = parseStat(read('/proc/stat') ?? '');
        const last = this._last;
        this._last = {at, now};
        const degrees = this._temperature ? Number(read(this._temperature)) : 0;
        this._side.text = degrees > 0 ? `${Math.round(degrees / 1000)}°C` : '';
        if (!last || !now.length)
            return;
        // It was out of sight for a while: the old graph no longer joins up.
        if (at - last.at > 8)
            this.history = [];
        [this.load, ...this.cores] = loads(last.now, now);
        this.history = [...this.history, this.load].slice(-HISTORY);
        this._big.text = percent(this.load);
        this._bars.queue_repaint();
        this._graph.queue_repaint();
    }

    // One small upright bar for each core.
    _drawCores(cr, w, h) {
        const n = this.cores.length, step = Math.min(10, w / Math.max(1, n)), bar = step * 0.6;
        this.cores.forEach((share, i) => {
            const x = w - (n - i) * step + (step - bar);
            ink(cr, this.colors.text, 0.18);
            cr.rectangle(x, 0, bar, h);
            cr.fill();
            ink(cr, this.shade(share));
            cr.rectangle(x, h * (1 - share), bar, h * share);
            cr.fill();
        });
    }

    _drawGraph(cr, w, h) {
        const top = 6, base = h - 1, c = this.colors.text;
        const points = this.history.map((v, i) =>
            [w - (this.history.length - 1 - i) * w / (HISTORY - 1), base - v * (base - top)]);
        ink(cr, c, 0.18);
        cr.setLineWidth(1);
        cr.moveTo(0, base);
        cr.lineTo(w, base);
        cr.stroke();
        if (points.length < 2)
            return;
        points.forEach(([x, y]) => cr.lineTo(x, y));
        cr.lineTo(w, base);
        cr.lineTo(points[0][0], base);
        cr.closePath();
        ink(cr, c, 0.16);
        cr.fill();
        points.forEach(([x, y]) => cr.lineTo(x, y));
        ink(cr, c, 0.95);
        cr.setLineWidth(1.8);
        cr.setLineJoin(1); // round
        cr.stroke();
    }

    paint() {
        super.paint();
        this._big.style = this.font(38, 300);
        this._bars.queue_repaint();
        this._graph.queue_repaint();
    }
}

export class MemoryCard extends SystemCard {
    constructor(host) {
        super(host);
        this._title.text = 'Memory';
        this._ring = canvas(host, (cr, w, h) => {
            if (this.data)
                drawRing(cr, w, h, 9, this.share, this.shade(this.share), this.colors.text);
        }, {width: host.px(86), height: host.px(86)});
        this._big = new St.Label({x_align: MIDDLE, y_align: MIDDLE, x_expand: true, y_expand: true});
        const dial = new St.Widget({layout_manager: new Clutter.BinLayout(), x_align: MIDDLE, y_align: MIDDLE, y_expand: true});
        dial.add_child(this._ring);
        dial.add_child(this._big);
        this._used = new St.Label({x_align: MIDDLE});
        this._swap = new St.Label({x_align: MIDDLE});
        for (const a of [dial, this._used, this._swap])
            this.actor.add_child(a);
        this.sample();
    }

    sample() {
        const text = read('/proc/meminfo');
        if (!text)
            return;
        const d = this.data = parseMemory(text);
        this.share = clamp(d.used / d.total);
        this._big.text = percent(this.share);
        this._used.text = `${gb(d.used)} of ${gb(d.total)} GB`;
        this._swap.text = d.swapTotal ? `Swap ${gb(d.swapUsed)} of ${gb(d.swapTotal)} GB` : 'No swap';
        this._ring.queue_repaint();
    }

    paint() {
        super.paint();
        this._big.style = this.font(20, 600);
        this._used.style = this.font(12, 600);
        this._swap.style = this.font(11, 500, 0.7);
        this._ring.queue_repaint();
    }
}

export class GraphicsCard extends SystemCard {
    constructor(host) {
        super(host);
        this._title.text = 'RAM & Graphics';
        this._cancel = new Gio.Cancellable();
        this.rows = [this._row('RAM')];
        this._cards = Graphics.all().slice(0, 2);
        for (const g of this._cards)
            this.rows.push(this._row(g.name));
        this.sample();
    }

    _row(name) {
        const row = {name: new St.Label({text: name, x_expand: true, y_align: END}), value: new St.Label({text: '–', y_align: END})};
        row.name.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        row.bar = canvas(this.host, (cr, w) => {
            const share = typeof row.share === 'number' ? row.share : 0;
            drawBar(cr, 0, 1, w, 6, share, this.shade(share), this.colors.text);
        }, {x_expand: true, height: this.host.px(8)});
        const line = new St.BoxLayout(), box = new St.BoxLayout({orientation: V, y_expand: true, y_align: MIDDLE});
        box.style = `spacing: ${this.host.px(5)}px;`;
        line.add_child(row.name);
        line.add_child(row.value);
        box.add_child(line);
        box.add_child(row.bar);
        this.actor.add_child(box);
        return row;
    }

    _set(row, share) {
        row.share = share;
        row.value.text = typeof share === 'number' ? percent(share) : share;
        row.bar.queue_repaint();
    }

    sample() {
        const text = read('/proc/meminfo');
        if (text) {
            const d = parseMemory(text);
            this._set(this.rows[0], clamp(d.used / d.total));
        }
        this._cards.forEach((g, i) => g.sample(this._cancel, share => this._set(this.rows[i + 1], share)));
    }

    paint() {
        super.paint();
        for (const row of this.rows) {
            row.name.style = this.font(12, 600);
            row.value.style = this.font(12, 600, 0.7);
            row.bar.queue_repaint();
        }
    }

    destroy() {
        this._cancel.cancel();
    }
}
