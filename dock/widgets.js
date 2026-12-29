// Widgets on the desktop: time, clock, calendar, weather, player, system and Bluetooth.
// They sit above the desktop icons and below every window, can be dragged
// anywhere, and take their colours from the wallpaper underneath them.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GnomeDesktop from 'gi://GnomeDesktop';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {cfg} from './config.js';
import {BluetoothCard} from './widget-bluetooth.js';
import {CalendarCard, ClockCard, TimeText} from './widget-clock.js';
import {getSound} from './widget-eq.js';
import {PlayerCard} from './widget-media.js';
import {CpuCard, GraphicsCard, MemoryCard} from './widget-system.js';
import {WeatherCard} from './widget-weather.js';
import {lightText, mix, Wallpaper} from './wallpaper.js';

const MARGIN = 36, CARD = 184, GAP = 16; // pixels, at 100% size
const DRAG_START = 6, GRID = 4, SAMPLE = 2; // SAMPLE is in seconds
const GOOD_ON_DARK = [74, 217, 115], GOOD_ON_LIGHT = [16, 110, 48];
const ACCENT_ON_DARK = [255, 105, 97], ACCENT_ON_LIGHT = [190, 30, 25];

// name: [setting, class, column, top, width]. These are the starting places.
const WIDGETS = {
    time: ['showTime', TimeText, 0, 0, 2],
    clock: ['showClock', ClockCard, 0, 122, 1],
    calendar: ['showCalendar', CalendarCard, 1, 122, 1],
    weather: ['showWeather', WeatherCard, 0, 122 + CARD + GAP, 1],
    player: ['showPlayer', PlayerCard, 0, 122 + 2 * (CARD + GAP), 2],
    cpu: ['showCpu', CpuCard, 2, 122, 1],
    memory: ['showMemory', MemoryCard, 3, 122, 1],
    graphics: ['showGraphics', GraphicsCard, 2, 122 + CARD + GAP, 1],
    bluetooth: ['showBluetooth', BluetoothCard, 3, 122 + CARD + GAP, 1],
};
// These start beside the others, or in the nearest free space as one block.
const BLOCK = ['cpu', 'memory', 'graphics', 'bluetooth'];

// Light or dark text, slightly tinted with the wallpaper colour.
function pick(under) {
    const light = lightText(under);
    return {
        text: mix(light ? [255, 255, 255] : [16, 18, 22], under, 0.1),
        accent: light ? ACCENT_ON_DARK : ACCENT_ON_LIGHT,
        good: light ? GOOD_ON_DARK : GOOD_ON_LIGHT,
        onAccent: light ? [20, 10, 10] : [255, 255, 255],
        card: light ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.32)',
        edge: light ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.10)',
        faint: light ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)',
    };
}

export class DesktopWidgets {
    constructor(dir) {
        this._ui = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._store = Gio.File.new_build_filenamev([GLib.get_user_config_dir(), 'desktop-redesign', 'positions.json']);
        this._places = this._readPlaces();
        const k = this._k = cfg.widgetScale / 100;
        this._layer = new Clutter.Actor({reactive: false});
        global.window_group.add_child(this._layer);

        const sound = getSound(dir);
        if (cfg.showPlayer && cfg.showEqualizer)
            sound.resume();
        else
            sound.suspend();

        this.widgets = {};
        const host = {
            dir, k, px: n => Math.round(n * k), card: Math.round(CARD * k),
            wide: Math.round((CARD * 2 + GAP) * k), ui: this._ui,
            isCovered: actor => this._isCovered(actor), resized: () => this._layout(),
        };
        for (const [name, [setting, Card]] of Object.entries(WIDGETS)) {
            if (!cfg[setting])
                continue;
            const w = this.widgets[name] = new Card(host);
            w.colors = pick([20, 22, 26]); // until the wallpaper has been read
            this._layer.add_child(w.actor);
            this._makeDraggable(name, w.actor);
        }

        this._ids = [
            [global.display, global.display.connect('restacked', () => this._restack())],
            [Main.layoutManager, Main.layoutManager.connect('monitors-changed', () => {
                this._shift = null;
                this._layout();
            })],
            [this._ui, this._ui.connect('changed', (_, key) => {
                if (key === 'clock-format')
                    this._tick();
            })],
        ];
        // Ticks once a minute, and also after waking up or changing time zone.
        this._clock = new GnomeDesktop.WallClock({time_only: true});
        this._ids.push([this._clock, this._clock.connect('notify::clock', () => this._tick())]);
        this._wallpaper = new Wallpaper(() => this._recolor());
        this._restack();
        this._tick();
        this._layout();
        this._sampler = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, SAMPLE, () => {
            for (const w of Object.values(this.widgets)) {
                if (w.sample && !this._isCovered(w.actor))
                    w.sample();
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    // GNOME reorders windows often; keep the widgets right above the desktop.
    _restack() {
        const desktop = global.window_group.get_children()
            .filter(a => a.meta_window?.window_type === Meta.WindowType.DESKTOP).at(-1);
        const below = desktop ?? Main.layoutManager._backgroundGroup;
        if (this._layer.get_previous_sibling() !== below)
            global.window_group.set_child_above_sibling(this._layer, below);
    }

    _tick() {
        const now = GLib.DateTime.new_now_local();
        for (const w of Object.values(this.widgets)) {
            w.now = now;
            w.tick?.();
        }
    }

    // ---- places ----
    _readPlaces() {
        try {
            const data = JSON.parse(new TextDecoder().decode(this._store.load_contents(null)[1]));
            return Object.fromEntries(Object.entries(data).filter(([, p]) =>
                Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)));
        } catch {
            return {};
        }
    }

    _layout() {
        const m = Main.layoutManager.primaryMonitor;
        if (!m)
            return;
        const width = Math.round((CARD * 2 + GAP) * this._k);
        const left = cfg.widgetsRight ? m.width - MARGIN - width : MARGIN;
        const top = Main.panel.height + MARGIN - 12;
        const waiting = [];
        for (const [name, w] of Object.entries(this.widgets)) {
            const [, , column, y] = WIDGETS[name], block = BLOCK.includes(name);
            const side = block && cfg.widgetsRight ? column - 4 : column; // on the inner side of the others
            const [px, py] = this._places[name] ??
                [left + Math.round(side * (CARD + GAP) * this._k), top + Math.round(y * this._k)];
            if (block && !this._places[name])
                waiting.push([w.actor, m.x + px, m.y + py]);
            else
                w.actor.set_position(...this._clamp(w.actor, m.x + px, m.y + py));
        }
        // Found once, so the block stays put when the player opens or closes.
        this._shift ??= this._findSpace(m, waiting, top);
        for (const [actor, x, y] of waiting)
            actor.set_position(...this._clamp(actor, x + this._shift[0], y + this._shift[1]));
        this._recolor();
    }

    // The smallest move that takes these widgets clear of all the others.
    _findSpace(m, waiting, top) {
        if (!waiting.length)
            return [0, 0];
        const gap = Math.round(GAP * this._k), card = Math.round(CARD * this._k);
        const moving = new Set(waiting.map(([actor]) => actor));
        const taken = Object.values(this.widgets).filter(w => !moving.has(w.actor))
            .map(({actor}) => [actor.x, actor.y, ...this._size(actor)]);
        const xs = waiting.map(([, x]) => x), ys = waiting.map(([, , y]) => y);
        const range = (low, high) => {
            const steps = [0];
            for (let v = Math.ceil(low); v <= high; v += 2 * GRID)
                steps.push(v);
            return steps.filter(v => v >= low && v <= high);
        };
        const free = (dx, dy) => waiting.every(([, x, y]) => taken.every(([tx, ty, tw, th]) =>
            x + dx >= tx + tw + gap || x + dx + card + gap <= tx || y + dy >= ty + th + gap || y + dy + card + gap <= ty));
        let best = null, distance = Infinity;
        for (const dx of range(m.x + gap - Math.min(...xs), m.x + m.width - gap - card - Math.max(...xs))) {
            for (const dy of range(m.y + top - Math.min(...ys), m.y + m.height - MARGIN - card - Math.max(...ys))) {
                const d = Math.hypot(dx, dy);
                if (d < distance && free(dx, dy))
                    [best, distance] = [[dx, dy], d];
            }
        }
        return best ?? [0, 0];
    }

    _monitorAt(x, y) {
        return Main.layoutManager.monitors.find(m =>
            x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height) ?? Main.layoutManager.primaryMonitor;
    }

    _clamp(actor, x, y) {
        const [w, h] = this._size(actor);
        const m = this._monitorAt(x + w / 2, y + h / 2);
        const top = m === Main.layoutManager.primaryMonitor ? m.y + Main.panel.height : m.y;
        return [Math.max(m.x, Math.min(x, m.x + m.width - w)), Math.max(top, Math.min(y, m.y + m.height - h))].map(Math.round);
    }

    _size(actor) {
        const [, w] = actor.get_preferred_width(-1);
        const [, h] = actor.get_preferred_height(w);
        return [w, h];
    }

    _makeDraggable(name, actor) {
        let from = null;
        const finish = () => {
            const moved = from?.moving;
            from = null;
            actor.opacity = 255;
            if (moved)
                this._drop(name, actor);
        };
        actor.connect('button-press-event', (_, event) => {
            // Leave presses on a widget's own buttons alone.
            for (let a = global.stage.get_event_actor(event); a && a !== actor; a = a.get_parent()) {
                if (a instanceof St.Button)
                    return Clutter.EVENT_PROPAGATE;
            }
            if (event.get_button() !== 1 || cfg.lockWidgets || from)
                return Clutter.EVENT_PROPAGATE;
            const [x, y] = event.get_coords();
            from = {x, y, ax: actor.x, ay: actor.y, moving: false};
            return Clutter.EVENT_STOP;
        });
        actor.connect('motion-event', (_, event) => {
            if (from && !(event.get_state() & Clutter.ModifierType.BUTTON1_MASK))
                finish(); // the release went missing
            if (!from)
                return Clutter.EVENT_PROPAGATE;
            const [x, y] = event.get_coords(), dx = x - from.x, dy = y - from.y;
            if (!from.moving && Math.hypot(dx, dy) < DRAG_START)
                return Clutter.EVENT_STOP;
            if (!from.moving) {
                from.moving = true;
                actor.opacity = 200;
                this._layer.set_child_above_sibling(actor, null);
            }
            const snap = v => Math.round(v / GRID) * GRID;
            actor.set_position(...this._clamp(actor, snap(from.ax + dx), snap(from.ay + dy)));
            return Clutter.EVENT_STOP;
        });
        actor.connect('button-release-event', () => {
            if (!from)
                return Clutter.EVENT_PROPAGATE;
            finish();
            return Clutter.EVENT_STOP;
        });
    }

    _drop(name, actor) {
        const m = Main.layoutManager.primaryMonitor;
        this._places[name] = [actor.x - m.x, actor.y - m.y];
        // Moving one widget must not make the block look for a new space later.
        for (const other of BLOCK) {
            const a = this.widgets[other]?.actor;
            if (a)
                this._places[other] ??= [a.x - m.x, a.y - m.y];
        }
        const bytes = new TextEncoder().encode(`${JSON.stringify(this._places, null, 2)}\n`);
        try {
            this._store.replace_contents(bytes, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        } catch (e) {
            console.error('macdock: could not save widget positions', e.message);
        }
        this._recolor();
    }

    // ---- is anything on top? ----
    _isCovered(actor) {
        if (Main.overview.visible || Main.layoutManager.primaryMonitor?.inFullscreen)
            return true;
        const [w, h] = actor.get_size(), {x, y} = actor;
        return global.get_window_actors().some(({meta_window: win}) => {
            if (win.minimized || win.window_type === Meta.WindowType.DESKTOP || !win.showing_on_its_workspace())
                return false;
            const f = win.get_frame_rect();
            return f.x <= x && f.y <= y && f.x + f.width >= x + w && f.y + f.height >= y + h;
        });
    }

    // ---- colours ----
    _recolor() {
        for (const w of Object.values(this.widgets)) {
            w.colors = pick(this._wallpaper.average(w.actor.x, w.actor.y, ...this._size(w.actor)));
            w.paint();
        }
    }

    destroy() {
        this._wallpaper.destroy();
        GLib.source_remove(this._sampler);
        this._ids.forEach(([object, id]) => object.disconnect(id));
        this._clock.run_dispose();
        for (const w of Object.values(this.widgets))
            w.destroy?.();
        this._layer.destroy();
    }
}
