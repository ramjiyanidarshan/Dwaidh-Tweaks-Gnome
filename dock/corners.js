// Rounds the corners of every app window, including apps that draw their own
// frame (Electron, browsers, older toolkits).
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import {cfg} from './config.js';

const TYPES = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];
const NAME = 'macdock-corners';

const RoundEffect = GObject.registerClass(
class MacdockRoundEffect extends Clutter.ShaderEffect {
    vfunc_get_static_snippet() {
        // Clutter pads the texture by 2px at the top left and 1px at the bottom right.
        // "area" is the visible window inside the texture; shadows outside it are kept.
        return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT,
            'uniform vec4 area; uniform vec2 full; uniform float radius;',
            `vec2 p = cogl_tex_coord_in[0].xy * (full + 3.0) - 2.0;
             vec2 q = abs(p - (area.xy + area.zw * 0.5)) - area.zw * 0.5;
             if (max(q.x, q.y) <= 0.0) {
                 vec2 c = q + radius;
                 if (c.x > 0.0 && c.y > 0.0)
                     cogl_color_out *= clamp(radius - length(c) + 0.5, 0.0, 1.0);
             }`);
    }

    setShape(area, full, radius) {
        this.set_uniform_float('area', 4, area);
        this.set_uniform_float('full', 2, full);
        this.set_uniform_float('radius', 1, [radius]);
        this.queue_repaint();
    }
});

export class RoundedWindows {
    constructor() {
        this._windows = new Map();
        this._createdId = global.display.connect('window-created', (_, win) => this._track(win));
        for (const actor of global.get_window_actors())
            this._track(actor.meta_window);
    }

    _track(win) {
        if (!win || this._windows.has(win) || !TYPES.includes(win.window_type))
            return;
        const data = {ownCorners: false, actor: win.get_compositor_private()};
        this._windows.set(win, data);
        const update = () => this._update(win);
        data.ids = ['size-changed', 'notify::fullscreen', 'notify::maximized-horizontally', 'notify::maximized-vertically', 'shown']
            .map(s => win.connect(s, update));
        data.ids.push(win.connect('unmanaging', () => this._untrack(win)));
        this._checkToolkit(win, data);
        update();
    }

    // libadwaita apps already draw round corners unless they are maximized.
    _checkToolkit(win, data) {
        const pid = win.get_pid();
        if (pid <= 0)
            return;
        Gio.File.new_for_path(`/proc/${pid}/maps`).load_contents_async(null, (f, res) => {
            try {
                const [, bytes] = f.load_contents_finish(res);
                data.ownCorners = new TextDecoder().decode(bytes).includes('libadwaita-1');
            } catch {
                return;
            }
            if (this._windows?.get(win) === data)
                this._update(win);
        });
    }

    _update(win) {
        const data = this._windows.get(win), actor = win.get_compositor_private();
        if (!data || !actor)
            return;
        const target = win.get_client_type() === Meta.WindowClientType.X11 ? actor.get_first_child() : actor;
        if (!target)
            return;
        const wanted = !win.fullscreen && (win.is_maximized() ? cfg.roundMaximized : !data.ownCorners);
        let effect = target.get_effect(NAME);
        if (!wanted) {
            if (effect)
                target.remove_effect(effect);
            return;
        }
        if (!effect) {
            effect = new RoundEffect();
            target.add_effect_with_name(NAME, effect);
            data.target = target;
        }
        const b = win.get_buffer_rect(), f = win.get_frame_rect();
        effect.setShape([f.x - b.x, f.y - b.y, f.width, f.height], [b.width, b.height], cfg.radius);
    }

    refresh() {
        for (const win of this._windows.keys())
            this._update(win);
    }

    _untrack(win) {
        const data = this._windows.get(win);
        if (!data)
            return;
        this._windows.delete(win);
        data.ids.forEach(id => win.disconnect(id));
        try {
            data.target?.remove_effect_by_name(NAME);
        } catch { } // the window is already gone
    }

    destroy() {
        global.display.disconnect(this._createdId);
        for (const win of [...this._windows.keys()])
            this._untrack(win);
        this._windows = null;
    }
}
