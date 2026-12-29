// Frosted glass behind notifications, the volume popup, system dialogs and the
// separate dialog windows of GTK apps. Each piece of glass holds live copies of
// what is behind it, blurred, so it follows whatever moves underneath.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {cfg} from './config.js';

const DIALOGS = [Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];
const RADIUS = {note: 22, dialog: 28, osd: 24, window: 18, apps: 30};
const LIGHT = [0.965, 0.965, 0.976], DARK = [0.11, 0.122, 0.149];

// Rounds the glass, lifts its colours and adds the tint and a bright rim.
const GlassEffect = GObject.registerClass(
class MacdockGlassEffect extends Clutter.ShaderEffect {
    vfunc_get_static_snippet() {
        return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT,
            'uniform vec2 full; uniform float radius; uniform vec4 tint; uniform float rim;',
            `vec2 p = cogl_tex_coord_in[0].xy * (full + 3.0) - 2.0;
             vec2 q = abs(p - full * 0.5) - full * 0.5 + radius;
             float edge = radius - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
             float a = cogl_color_out.a;
             vec3 c = a > 0.0 ? cogl_color_out.rgb / a : vec3(0.0);
             c = clamp(mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.6), 0.0, 1.0);
             c = mix(c, tint.rgb, tint.a);
             c = mix(c, vec3(1.0), rim * clamp(1.5 - edge, 0.0, 1.0) * (1.0 - 0.6 * p.y / full.y));
             cogl_color_out = vec4(c, 1.0) * a * clamp(edge + 0.5, 0.0, 1.0);`);
    }

    set(full, radius, tint, rim) {
        this.set_uniform_float('full', 2, full);
        this.set_uniform_float('radius', 1, [radius]);
        this.set_uniform_float('tint', 4, tint);
        this.set_uniform_float('rim', 1, [rim]);
        this.queue_repaint();
    }
});

const isDark = () => St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_DARK;

export class Glass {
    // "win" is set for app windows, which are drawn from the windows below them.
    constructor(kind, parent, target, win = null) {
        this.kind = kind;
        this._target = target;
        this._win = win;
        this._pairs = [];
        this.actor = new Clutter.Actor({reactive: false, layout_manager: new Clutter.BinLayout()});
        this._blur = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR, enabled: false});
        this._shape = new GlassEffect();
        const pane = this._pane = new Clutter.Actor({x_expand: true, y_expand: true});
        this._scene = new Clutter.Actor();
        pane.add_child(this._scene);
        pane.add_effect(this._blur);
        this.actor.add_child(pane);
        this.actor.add_effect(this._shape);
        this.actor.connect('destroy', () => {
            this.actor = null;
            this.onGone?.();
        });
        if (win) {
            this.actor.hide(); // until follow() knows the window's size
            parent.insert_child_at_index(this.actor, 0);
        } else {
            this._scene.add_child(new Clutter.Clone({source: global.window_group}));
            // A holder with no size of its own, so the glass never changes the panel's size.
            this._holder = new Clutter.Actor({min_width: 0, natural_width: 0, min_height: 0, natural_height: 0,
                x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.START});
            this._holder.connect('destroy', () => (this._holder = null));
            this.actor.hide(); // until _align() knows the panel's size
            this._holder.add_child(this.actor);
            parent.insert_child_below(this._holder, target);
            this._targetIds = ['notify::allocation', 'notify::mapped'].map(signal =>
                target.connect(signal, () => this._alignSoon()));
            this._alignSoon();
            this._goneId = target.connect('destroy', () => {
                this._target = null;
                this.destroy();
            });
        }
        this.actor.connect('notify::allocation', () => this._reshape());
        this.update();
    }

    update() {
        const dark = isDark();
        const large = this.kind === 'apps'; // many small names on it, so it needs to be calmer
        this._blur.radius = Math.max(cfg.glassBlur, large ? 36 : 0) * St.ThemeContext.get_for_stage(global.stage).scale_factor;
        if (this._target) {
            this._target.add_style_class_name('macdock-glass');
            this._target[dark ? 'add_style_class_name' : 'remove_style_class_name']('macdock-glass-dark');
        }
        // Dark text needs a milkier glass than light text does.
        // An app paints its own tint, so its text and glass always match.
        this._tint = [...dark ? DARK : LIGHT, this._win ? 0 : Math.min(95, Math.max(cfg.glassTint, large ? 62 : 0) + (dark ? 0 : 18)) / 100];
        this._rim = this._win ? 0 : dark ? 0.28 : 0.6;
        if (this._win)
            this.restack();
        this._reshape();
    }

    _reshape() {
        const [w, h] = this.actor.allocation.get_size();
        if (w <= 0 || h <= 0)
            return;
        this._shape.set([w, h], Math.min(RADIUS[this.kind], w / 2, h / 2), this._tint, this._rim);
        // Clipping and blurring need a real size, so they wait for the first layout.
        this._pane.clip_to_allocation = true;
        this._blur.enabled = w >= 16 && h >= 16;
    }

    restack() {
        this._scene.destroy_all_children();
        this._pairs = [];
        const add = source => {
            const clone = new Clutter.Clone({source, visible: false});
            this._scene.add_child(clone);
            this._pairs.push([clone, source]);
        };
        add(Main.layoutManager._backgroundGroup);
        for (const actor of global.get_window_actors()) {
            if (actor.meta_window === this._win)
                break;
            if (actor.meta_window?.showing_on_its_workspace())
                add(actor);
        }
    }

    // GNOME may be measuring the panel again just now, so keep trying until it has a place.
    _alignSoon() {
        this._later ||= global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            if (this._target?.mapped && !this._align())
                return true;
            this._later = 0;
            return false;
        });
    }

    // Reads the place between frames; asking for it during a layout would upset that layout.
    _align() {
        if (!this.actor || !this._target?.has_allocation() || !this._holder.has_allocation())
            return false;
        const b = this._target.get_allocation_box(), o = this._holder.get_allocation_box();
        this._place(b.x1 - o.x1, b.y1 - o.y1, b.x2 - b.x1, b.y2 - b.y1);
        return true;
    }

    _place(x, y, w, h) {
        this.actor.set_position(x, y);
        this.actor.set_size(w, h);
        this.actor.visible = w >= 16 && h >= 16; // blurring needs a real size
    }

    // Runs before each frame while the panel is on screen.
    follow() {
        if (!this.actor?.get_parent()?.mapped)
            return;
        if (this._win) {
            const b = this._win.get_buffer_rect(), f = this._win.get_frame_rect();
            this._place(f.x - b.x, f.y - b.y, f.width, f.height);
            for (const [clone, source] of this._pairs) {
                clone.set_position(source.x, source.y);
                clone.visible = source.width > 0 && source.height > 0; // a new window has no size yet
            }
        } else {
            this._align();
        }
        if (!this.actor.has_allocation())
            return;
        const [x, y] = this.actor.get_transformed_position();
        if (Number.isFinite(x) && (x !== this._x || y !== this._y)) {
            this._x = x;
            this._y = y;
            this._scene.set({translation_x: -x, translation_y: -y});
        }
    }

    destroy() {
        if (this._later)
            global.compositor.get_laters().remove(this._later);
        this._later = 0;
        if (this._target && !this._win) {
            this._targetIds.forEach(id => this._target.disconnect(id));
            this._target.disconnect(this._goneId);
            this._target.remove_style_class_name('macdock-glass');
            this._target.remove_style_class_name('macdock-glass-dark');
        }
        this._target = null;
        this.actor?.destroy();
        this._holder?.destroy();
    }
}

export class GlassPanels {
    constructor() {
        this._all = new Map(); // actor or window -> Glass
        this._banners = Main.messageTray._bannerBin;
        this._banners.connectObject('child-added', (_, child) => this._watchBanner(child), this);
        this._banners.get_children().forEach(child => this._watchBanner(child));

        this._dialogs = Main.layoutManager.modalDialogGroup;
        this._dialogs.connectObject('child-added', (_, child) => this._watchDialog(child), this);
        this._dialogs.get_children().forEach(child => this._watchDialog(child));

        Main.uiGroup.connectObject('child-added', (_, child) => this._watchOsd(child), this);
        Main.uiGroup.get_children().forEach(child => this._watchOsd(child));

        this._windows = new Set();
        this._asked = new WeakSet();
        global.display.connectObject(
            'window-created', (_, win) => this._watchWindow(win),
            'restacked', () => {
                for (const glass of this._all.values()) {
                    if (glass._win)
                        glass.restack();
                }
            }, this);
        global.get_window_actors().forEach(actor => this._watchWindow(actor.meta_window));

        global.stage.connectObject('before-update', () => {
            for (const glass of this._all.values())
                glass.follow();
        }, this);
        St.Settings.get().connectObject('notify::color-scheme', () => this.refresh(), this);
    }

    _add(kind, parent, target, win = null) {
        const key = win ?? target;
        if (this._all.has(key))
            return;
        const glass = new Glass(kind, parent, target, win);
        glass.onGone = () => this._all?.delete(key);
        this._all.set(key, glass);
    }

    _watchBanner(child) {
        if (child.has_style_class_name?.('notification-banner'))
            this._add('note', this._banners, child);
    }

    _watchDialog(child) {
        const check = () => {
            const box = child.dialogLayout?._dialog;
            if (child.visible && box)
                this._add('dialog', child.dialogLayout, box);
        };
        child.connectObject('notify::visible', check, this);
        check();
    }

    _watchOsd(child) {
        const box = child._hbox;
        if (box?.has_style_class_name?.('osd-window'))
            this._add('osd', child, box);
    }

    // Only GTK apps are made see-through by glass.css, so only they need glass.
    _watchWindow(win) {
        if (!win || this._windows.has(win))
            return;
        this._windows.add(win);
        win.connectObject('unmanaging', () => {
            this._windows.delete(win);
            this._all.get(win)?.destroy();
        }, this);
        // A window's type and size can settle after it opens.
        for (const signal of ['shown', 'size-changed', 'notify::resizeable', 'notify::window-type'])
            win.connectObject(signal, () => this._checkWindow(win), this);
        this._checkWindow(win);
    }

    _checkWindow(win) {
        const small = () => {
            const f = win.get_frame_rect(), m = Main.layoutManager.monitors[win.get_monitor()];
            return m && f.width * f.height < m.width * m.height * 0.4;
        };
        const wanted = DIALOGS.includes(win.window_type) ||
            win.window_type === Meta.WindowType.NORMAL && !win.resizeable;
        if (!wanted || this._all.has(win) || this._asked.has(win) || win.get_pid() <= 0 || !small())
            return;
        this._asked.add(win);
        Gio.File.new_for_path(`/proc/${win.get_pid()}/maps`).load_contents_async(null, (f, res) => {
            let gtk = false;
            try {
                gtk = /libgtk-[34]\.so/.test(new TextDecoder().decode(f.load_contents_finish(res)[1]));
            } catch { }
            const actor = this._windows?.has(win) ? win.get_compositor_private() : null;
            if (gtk && actor)
                this._add('window', actor, null, win);
        });
    }

    refresh() {
        for (const glass of this._all.values())
            glass.update();
    }

    destroy() {
        for (const object of [this._banners, this._dialogs, Main.uiGroup, global.display, global.stage, St.Settings.get(),
            ...this._dialogs.get_children(), ...this._windows]) {
            try {
                object.disconnectObject(this);
            } catch { } // already gone while GNOME is closing
        }
        for (const glass of [...this._all.values()])
            glass.destroy();
        this._all = this._windows = null;
    }
}
