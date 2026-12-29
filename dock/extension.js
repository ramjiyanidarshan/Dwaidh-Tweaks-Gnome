// Mac-style behaviour for the Ubuntu dock. The normal dock stays in charge of
// clicks, menus and dragging; this draws a magnified copy over it on hover.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {RoundedWindows} from './corners.js';
import {DesktopWidgets} from './widgets.js';
import {MenuBar} from './menubar.js';
import {ClearBar} from './clearbar.js';
import {GlassPanels} from './glass.js';
import {Launcher} from './launcher.js';
import {Gtk3Colours} from './gtk3.js';
import {cfg, ConfigWatcher} from './config.js';

const CLOSE_DELAY = 300;    // time before a popup closes, in ms
const PREVIEW_W = 220, PREVIEW_H = 135;
const MAX_FILES = 12;       // items listed for each folder

const FILES_APPS = ['org.gnome.Nautilus.desktop', 'io.github.ramjiyanidarshan.Navigator.desktop'];
const TRASH_APP = 'location:trash:';
const TEXTURE = 96;
const HELD_DELAY = 200;

const now = () => GLib.get_monotonic_time() / 1000;
const rectOf = actor => {
    const [x, y] = actor.get_transformed_position();
    const [w, h] = actor.get_transformed_size();
    return {x, y, w, h};
};
const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

// Short text for when something was deleted, such as "14:20", "Yesterday" or "3 Dec".
function whenDeleted(date, now) {
    if (!date)
        return '';
    const midnight = d => GLib.DateTime.new_local(d.get_year(), d.get_month(), d.get_day_of_month(), 0, 0, 0);
    const days = Math.round(midnight(now).difference(midnight(date)) / GLib.TIME_SPAN_DAY);
    if (days <= 0)
        return date.format('%H:%M');
    if (days === 1)
        return 'Yesterday';
    return date.format(date.get_year() === now.get_year() ? '%-d %b' : '%-d %b %Y');
}

class DockEffect {
    constructor(dock, launchpadIcon) {
        this._dock = dock;
        this._dash = dock.dash;
        this._launchpadIcon = launchpadIcon;
        this._settings = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.dash-to-dock'});
        this._items = [];
        this._amount = 0;
        this._x = 0;
        this._showApps = this._dash._showAppsIcon;

        this._layer = new St.Widget({reactive: false, visible: false});
        Main.uiGroup.insert_child_above(this._layer, dock);
        this._label = new St.Label({style_class: 'macdock-label', visible: false});
        Main.uiGroup.add_child(this._label);

        // The timeline needs a mapped actor, so an invisible helper keeps it alive.
        this._clock = new St.Widget({width: 1, height: 1, opacity: 0, reactive: false});
        Main.uiGroup.add_child(this._clock);
        this._timeline = new Clutter.Timeline({actor: this._clock, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => this._tick());

        this._hoverId = dock._box.connect('notify::hover', () => {
            if (dock._box.hover)
                this._start();
        });
        this._destroyId = dock.connect('destroy', () => {
            this._dock = null;
            this.destroy();
        });
        this._setLaunchpad(true);
    }

    // Hooks the function that draws the app drawer button, because Ubuntu
    // redraws it whenever its size or style changes.
    _setLaunchpad(on) {
        const base = this._showApps?.icon;
        if (!base)
            return;
        if (on) {
            this._createIcon = base.createIcon;
            base.createIcon = size => {
                const icon = this._createIcon.call(base, size);
                icon.gicon = this._launchpadIcon;
                return icon;
            };
        } else {
            base.createIcon = this._createIcon;
        }
        if (base.icon)
            base.update();
    }

    _sources() {
        const list = this._dash._box.get_children()
            .filter(c => c.child?.icon?.icon && !c.animatingOut)
            .map(c => ({container: c, app: c.child.app, base: c.child.icon.icon, button: c.child}));
        if (this._showApps?.visible && this._showApps.icon?.icon)
            list.push({container: this._showApps, app: null, base: this._showApps.icon.icon, button: null});
        return list;
    }

    _start() {
        if (this._timeline.is_playing() || !this._dash._isHorizontal)
            return;
        this._last = now();
        this._outSince = 0;
        this._timeline.start();
    }

    _build(sources) {
        this._clearItems();
        const alpha = this._settings.get_double('background-opacity');
        this._bg = new St.Widget({style_class: 'macdock-bg', style: `background-color: rgba(42, 46, 54, ${alpha});`});
        this._layer.add_child(this._bg);
        const line = this._dash._separator;
        if (line?.visible) {
            this._line = new St.Widget({style_class: 'macdock-separator'});
            this._layer.add_child(this._line);
        }
        for (const s of sources) {
            const texture = s.app
                ? s.app.create_icon_texture(TEXTURE)
                : new St.Icon({gicon: this._launchpadIcon, icon_size: TEXTURE});
            texture.set_pivot_point(0.5, 1);
            const dot = new St.Widget({style_class: 'macdock-dot', width: 4, height: 4});
            this._layer.add_child(texture);
            this._layer.add_child(dot);
            // Ubuntu's own tooltip would sit behind the enlarged icon.
            s.container.showLabel = () => {};
            s.container.hideLabel?.();
            this._items.push({...s, texture, dot});
        }
    }

    _zoom() {
        return cfg.magnify ? cfg.zoom / 100 : 0;
    }

    _clearItems() {
        for (const i of this._items) {
            try {
                delete i.container.showLabel;
            } catch { }
        }
        this._items = [];
        this._line = null;
        this._layer.destroy_all_children();
    }

    // Position of a point at distance d from the pointer after magnification.
    // The point under the pointer never moves, so clicks always hit what you see.
    _shift(d, a) {
        const c = Math.max(-cfg.reach, Math.min(cfg.reach, d));
        return d + a * (c / 2 + cfg.reach / (2 * Math.PI) * Math.sin(Math.PI * c / cfg.reach));
    }

    _scale(d, a) {
        return Math.abs(d) >= cfg.reach ? 1 : 1 + a * Math.cos(Math.PI * d / (2 * cfg.reach)) ** 2;
    }

    _tick() {
        try {
            this._update();
        } catch (e) {
            console.error('macdock', e);
            this._stop();
        }
    }

    _update() {
        const t = now(), dt = Math.min(100, t - this._last);
        this._last = t;
        const [px, py, mods] = global.get_pointer();
        const bg = rectOf(this._dash._background);
        const screen = Main.layoutManager.monitors[this._dock.monitorIndex] ?? Main.layoutManager.primaryMonitor;
        const usable = this._dock.mapped &&
            [Shell.ActionMode.NORMAL, Shell.ActionMode.OVERVIEW].includes(Main.actionMode);
        const zone = {x: bg.x, y: bg.y, w: bg.w, h: screen.y + screen.height - bg.y};
        const over = usable && inside(zone, px, py);

        const pressed = (mods & (Clutter.ModifierType.BUTTON1_MASK | Clutter.ModifierType.BUTTON3_MASK)) !== 0;
        if (pressed)
            this._pressedAt ||= t;
        else
            this._pressedAt = 0;
        const held = pressed && t - this._pressedAt > HELD_DELAY; // dragging: show the real dock

        const target = over && !held ? 1 : 0;
        if (St.Settings.get().enable_animations)
            this._amount += (target - this._amount) * (1 - Math.exp(-dt / 55));
        else
            this._amount = target;
        if (Math.abs(target - this._amount) < 0.004)
            this._amount = target;
        if (over)
            this._x = px;

        const sources = this._sources();
        if (sources.length !== this._items.length || sources.some((s, i) => s.base !== this._items[i].base))
            this._build(sources);

        const active = this._amount > 0;
        this._layer.visible = active;
        this._dash.opacity = active ? 0 : 255;
        const a = this._zoom() * this._amount;
        let hovered = null, best = Infinity;
        for (const i of this._items) {
            const r = rectOf(i.base);
            const d = r.x + r.w / 2 - this._x;
            i.cx = this._x + this._shift(d, a);
            i.top = r.y + r.h - r.h * this._scale(d, a);
            i.texture.set_position(Math.round(i.cx - TEXTURE / 2), Math.round(r.y + r.h - TEXTURE));
            const s = r.h / TEXTURE * this._scale(d, a);
            i.texture.set_scale(s, s);
            i.dot.visible = !!i.app && i.app.state === Shell.AppState.RUNNING;
            i.dot.set_position(Math.round(i.cx - 2), Math.round(bg.y + bg.h - 6));
            if (over && Math.abs(d) < best) {
                best = Math.abs(d);
                hovered = i;
            }
        }
        const left = this._x + this._shift(bg.x - this._x, a);
        const right = this._x + this._shift(bg.x + bg.w - this._x, a);
        this._bg?.set_position(Math.round(left), Math.round(bg.y));
        this._bg?.set_size(Math.round(right - left), Math.round(bg.h));
        if (this._line && this._dash._separator) {
            const r = rectOf(this._dash._separator);
            this._line.set_position(Math.round(this._x + this._shift(r.x + r.w / 2 - this._x, a)), Math.round(bg.y + 12));
            this._line.set_size(1, Math.round(bg.h - 24));
        }

        this._updatePopup(hovered, {t, px, py, over, usable, pressed, bg, screen});
        this._updateLabel(hovered, screen);
        if (!over && !active && !this._popup)
            this._stop();
    }

    _updateLabel(item, screen) {
        this._label.visible = !!item && !this._popup;
        if (!this._label.visible)
            return;
        const text = item.app?.get_name() ?? 'Apps';
        if (this._label.text !== text)
            this._label.text = text;
        const [, w] = this._label.get_preferred_width(-1);
        const [, h] = this._label.get_preferred_height(-1);
        const x = Math.max(screen.x + 4, Math.min(item.cx - w / 2, screen.x + screen.width - w - 4));
        this._label.set_position(Math.round(x), Math.round(item.top - h - 8));
    }

    _updatePopup(item, s) {
        if (!s.usable || s.pressed && s.over) {
            this._closePopup();
            this._blocked = item?.base ?? null; // stay closed until another icon is hovered
            return;
        }
        if (item) {
            this._outSince = 0;
            if (item.base !== this._candidate) {
                this._candidate = item.base;
                this._candidateSince = s.t;
                this._blocked = null;
            }
            const delay = this._popup ? 150 : cfg.popupDelay;
            if (this._blocked !== item.base && this._popupFor !== item.base && s.t - this._candidateSince > delay)
                this._openPopup(item, s);
            return;
        }
        this._candidate = null;
        this._blocked = null;
        if (!this._popup)
            return;
        const r = rectOf(this._popup);
        r.h = s.bg.y - r.y; // includes the gap down to the dock
        if (inside(r, s.px, s.py))
            this._outSince = 0;
        else if (!this._outSince)
            this._outSince = s.t;
        else if (s.t - this._outSince > CLOSE_DELAY)
            this._closePopup();
    }

    _windows(app) {
        return (app?.get_windows() ?? [])
            .filter(w => !w.skip_taskbar && w.get_compositor_private()).slice(0, 5);
    }

    _openPopup(item, s) {
        this._closePopup();
        this._popupFor = item.base;
        const windows = cfg.previews ? this._windows(item.app) : [];
        const files = cfg.filesPopup && FILES_APPS.includes(item.app?.get_id());
        const trash = cfg.trashPopup && !!item.app?.get_id()?.startsWith(TRASH_APP);
        if (!windows.length && !files && !trash)
            return;
        const popup = new St.BoxLayout({
            style_class: 'macdock-popup', reactive: true,
            orientation: Clutter.Orientation.VERTICAL,
        });
        this._popup = popup;
        if (windows.length)
            popup.add_child(this._windowRow(windows));
        if (files)
            popup.add_child(this._fileBrowser());
        if (trash)
            popup.add_child(this._trashList());
        Main.layoutManager.addTopChrome(popup);
        const anchor = item.cx, bottom = s.bg.y - Math.round(rectOf(item.base).h * this._zoom()) - 4;
        const place = () => {
            const [, w] = popup.get_preferred_width(-1);
            const [, h] = popup.get_preferred_height(w);
            const x = Math.max(s.screen.x + 8, Math.min(anchor - w / 2, s.screen.x + s.screen.width - w - 8));
            popup.set_position(Math.round(x), Math.round(Math.max(s.screen.y + 32, bottom - h)));
        };
        this._place = place;
        place();
        popup.opacity = 0;
        popup.ease({opacity: 255, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    _closePopup() {
        this._popupFor = null;
        this._place = null;
        this._cancel?.cancel();
        this._cancel = null;
        const p = this._popup;
        this._popup = null;
        p?.destroy();
    }

    _windowRow(windows) {
        const row = new St.BoxLayout({style_class: 'macdock-windows', x_align: Clutter.ActorAlign.CENTER});
        for (const win of windows) {
            const source = win.get_compositor_private();
            const [w, h] = source.get_size();
            const k = Math.min(PREVIEW_W / Math.max(w, 1), PREVIEW_H / Math.max(h, 1), 1);
            const box = new St.BoxLayout({
                style_class: 'macdock-window-box', orientation: Clutter.Orientation.VERTICAL,
            });
            const frame = new St.Bin({width: PREVIEW_W, height: PREVIEW_H});
            frame.set_child(new Clutter.Clone({
                source, width: w * k, height: h * k,
                x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
            }));
            box.add_child(frame);
            const title = new St.Label({
                style_class: 'macdock-title', text: win.get_title() ?? '',
                x_align: Clutter.ActorAlign.CENTER, style: `max-width: ${PREVIEW_W}px;`,
            });
            title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            box.add_child(title);
            const button = new St.Button({style_class: 'macdock-window', child: box, track_hover: true});
            button.connect('clicked', () => {
                this._closePopup();
                if (win.get_compositor_private())
                    Main.activateWindow(win);
            });
            row.add_child(button);
        }
        return row;
    }

    _row(gicon, text, onClick, detail = '') {
        const box = new St.BoxLayout({style_class: 'macdock-row-box', x_expand: true, x_align: Clutter.ActorAlign.FILL});
        box.add_child(new St.Icon({gicon, icon_size: 18}));
        const label = new St.Label({text, y_align: Clutter.ActorAlign.CENTER, x_expand: true});
        label.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
        box.add_child(label);
        if (detail)
            box.add_child(new St.Label({style_class: 'macdock-detail', text: detail, y_align: Clutter.ActorAlign.CENTER}));
        const button = new St.Button({
            style_class: 'macdock-row', child: box, track_hover: true,
            x_expand: true, x_align: Clutter.ActorAlign.FILL,
        });
        button.connect('clicked', onClick);
        return button;
    }

    _open(file) {
        this._closePopup();
        Main.overview.hide();
        Gio.AppInfo.launch_default_for_uri_async(file.get_uri(),
            global.create_app_launch_context(0, -1), null, (_, res) => {
                try {
                    Gio.AppInfo.launch_default_for_uri_finish(res);
                } catch (e) {
                    Main.notifyError('Could not open the item', e.message);
                }
            });
    }

    _fileBrowser() {
        const D = GLib.UserDirectory, home = GLib.get_home_dir();
        const places = [[home, 'Home', 'user-home'],
            [GLib.get_user_special_dir(D.DIRECTORY_DESKTOP), null, 'user-desktop'],
            [GLib.get_user_special_dir(D.DIRECTORY_DOCUMENTS), null, 'folder-documents'],
            [GLib.get_user_special_dir(D.DIRECTORY_DOWNLOAD), null, 'folder-download'],
            [GLib.get_user_special_dir(D.DIRECTORY_PICTURES), null, 'folder-pictures'],
            [GLib.get_user_special_dir(D.DIRECTORY_MUSIC), null, 'folder-music'],
            [GLib.get_user_special_dir(D.DIRECTORY_VIDEOS), null, 'folder-videos'],
        ].filter(([path, name]) => path && (name || path !== home));
        const box = new St.BoxLayout({style_class: 'macdock-files'});
        const left = new St.BoxLayout({style_class: 'macdock-places', orientation: Clutter.Orientation.VERTICAL});
        const right = new St.BoxLayout({style_class: 'macdock-contents', orientation: Clutter.Orientation.VERTICAL});
        box.add_child(left);
        box.add_child(right);
        const rows = [];
        const select = (row, file) => {
            rows.forEach(r => (r.checked = r === row));
            this._list(file, right);
        };
        for (const [path, name, icon] of places) {
            const file = Gio.File.new_for_path(path);
            const row = this._row(Gio.ThemedIcon.new_from_names([icon, 'folder']),
                name ?? GLib.path_get_basename(path), () => this._open(file));
            row.connect('notify::hover', () => {
                if (row.hover && !row.checked)
                    select(row, file);
            });
            rows.push(row);
            left.add_child(row);
        }
        // Fixed height so the popup does not jump between folders.
        right.height = MAX_FILES * 30 + 34;
        select(rows[0], Gio.File.new_for_path(home));
        return box;
    }

    // Up to 500 entries of a folder, read in the background.
    _readFolder(folder, extra, cancel) {
        return new Promise((resolve, reject) => {
            folder.enumerate_children_async(`standard::name,standard::display-name,standard::icon,standard::type,${extra}`,
                Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancel, (o, res) => {
                    try {
                        o.enumerate_children_finish(res).next_files_async(500, GLib.PRIORITY_DEFAULT, cancel, (en, r) => {
                            try {
                                resolve(en.next_files_finish(r));
                            } catch (e) {
                                reject(e);
                            }
                            en.close_async(GLib.PRIORITY_DEFAULT, null, null);
                        });
                    } catch (e) {
                        reject(e);
                    }
                });
        });
    }

    _trashList() {
        const folder = Gio.File.new_for_uri(this.trashUri ?? 'trash:///');
        const box = new St.BoxLayout({style_class: 'macdock-trash', orientation: Clutter.Orientation.VERTICAL});
        const title = new St.Label({style_class: 'macdock-heading', text: 'Trash'});
        const list = new St.BoxLayout({style_class: 'macdock-trash-list', orientation: Clutter.Orientation.VERTICAL});
        box.add_child(title);
        box.add_child(list);
        this._fillTrash(folder, title, list);
        return box;
    }

    async _fillTrash(folder, title, list) {
        this._cancel?.cancel();
        const cancel = this._cancel = new Gio.Cancellable();
        const note = text => list.add_child(new St.Label({style_class: 'macdock-note', text}));
        try {
            const files = await this._readFolder(folder, 'trash::deletion-date', cancel);
            if (cancel.is_cancelled())
                return;
            const time = f => f.get_deletion_date()?.to_unix() ?? 0;
            files.sort((a, b) => time(b) - time(a) || a.get_display_name().localeCompare(b.get_display_name()));
            if (files.length) {
                const count = files.length === 500 ? '500+' : files.length;
                title.text = `Trash: ${count} ${files.length === 1 ? 'item' : 'items'}`;
                const now = GLib.DateTime.new_now_local();
                for (const f of files.slice(0, MAX_FILES)) {
                    list.add_child(this._row(f.get_icon(), f.get_display_name(), () => this._open(folder),
                        whenDeleted(f.get_deletion_date(), now)));
                }
                if (files.length > MAX_FILES)
                    note(`${files.length === 500 ? 'Many' : files.length - MAX_FILES} more in the Trash`);
                const open = new St.Button({style_class: 'macdock-button', label: 'Open Trash', track_hover: true});
                open.connect('clicked', () => this._open(folder));
                list.add_child(open);
            } else {
                note('The Trash is empty');
            }
        } catch {
            if (cancel.is_cancelled())
                return;
            note('The Trash could not be read');
        }
        this._place?.(); // the popup grew, so line it up with the dock again
    }

    async _list(folder, target) {
        this._cancel?.cancel();
        const cancel = this._cancel = new Gio.Cancellable();
        const note = text => target.add_child(new St.Label({style_class: 'macdock-note', text}));
        try {
            const files = await this._readFolder(folder, 'standard::is-hidden', cancel);
            if (cancel.is_cancelled())
                return;
            const isDir = f => f.get_file_type() === Gio.FileType.DIRECTORY;
            const shown = files.filter(f => !f.get_is_hidden())
                .sort((a, b) => isDir(b) - isDir(a) || a.get_display_name().localeCompare(b.get_display_name()));
            target.destroy_all_children();
            for (const f of shown.slice(0, MAX_FILES))
                target.add_child(this._row(f.get_icon(), f.get_display_name(), () => this._open(folder.get_child(f.get_name()))));
            if (!shown.length)
                note('This folder is empty');
            else if (shown.length > MAX_FILES)
                note(`${shown.length - MAX_FILES}${files.length === 500 ? '+' : ''} more. Click the folder name to see all.`);
        } catch (e) {
            if (cancel.is_cancelled())
                return;
            target.destroy_all_children();
            note('This folder could not be read');
        }
    }

    _stop() {
        this._timeline.stop();
        this._amount = 0;
        this._closePopup();
        this._clearItems();
        this._layer.hide();
        this._label.hide();
        this._candidate = this._blocked = null;
        if (this._dock)
            this._dash.opacity = 255;
    }

    destroy() {
        if (this._gone)
            return;
        this._gone = true;
        this._stop();
        this.apps?.destroy();
        if (this._dock) {
            this._dock._box.disconnect(this._hoverId);
            this._dock.disconnect(this._destroyId);
            this._setLaunchpad(false);
        }
        this._layer.destroy();
        this._label.destroy();
        this._clock.destroy();
        this.onGone?.();
    }
}

// Lets the apps button of a dock open our own panel instead of Ubuntu's app screen.
class AppsButton {
    constructor(dock, open) {
        this._button = dock.dash.showAppsButton;
        this._button.toggle_mode = false;
        this._button.connectObject('clicked', (_, which) => which === Clutter.BUTTON_SECONDARY || open(), 'destroy', () => (this._button = null), this);
    }

    destroy() {
        this._button?.disconnectObject(this);
        if (this._button)
            this._button.toggle_mode = true;
    }
}

export default class MacDock extends Extension {
    enable() {
        this._effects = new Map();
        this._icon = Gio.icon_new_for_string(this.dir.get_child('launchpad.svg').get_path());
        this._config = new ConfigWatcher(this.dir, () => this._apply());
        this._gtk3 = new Gtk3Colours(this.dir);
        this._apply();
        // Docks are rebuilt when monitors or settings change, so watch for new ones.
        this._addedId = Main.uiGroup.connect('child-added', () => this._queueScan());
        this._queueScan();
    }

    // Starts, updates or stops each feature to match the settings.
    _apply() {
        if (cfg.corners) {
            this._corners ??= new RoundedWindows();
            this._corners.refresh();
        } else {
            this._corners?.destroy();
            this._corners = null;
        }

        if (cfg.launcher) {
            this._launcher ??= new Launcher();
            this._launcher.refresh();
        } else {
            this._launcher?.destroy();
            this._launcher = null;
        }
        this._hookButtons();

        const shown = Object.keys(cfg).filter(key => key.startsWith('show'));
        const look = JSON.stringify([...shown, 'widgetScale', 'widgetsRight', 'layoutStamp',
            'weatherCity', 'weatherUnits', 'weatherStamp'].map(key => cfg[key]));
        if (look !== this._look) {
            this._look = look;
            this._widgets?.destroy();
            this._widgets = shown.some(key => cfg[key]) ? new DesktopWidgets(this.dir) : null;
        }

        if (cfg.clockRight) {
            this._menuBar ??= new MenuBar();
        } else {
            this._menuBar?.destroy();
            this._menuBar = null;
        }

        if (cfg.barClear) {
            this._bar ??= new ClearBar();
            this._bar.refresh();
        } else {
            this._bar?.destroy();
            this._bar = null;
        }

        if (cfg.glass) {
            this._glass ??= new GlassPanels();
            this._glass.refresh();
        } else {
            this._glass?.destroy();
            this._glass = null;
        }
    }

    _hookButtons() {
        for (const [dock, effect] of this._effects) {
            if (this._launcher && !effect.apps)
                effect.apps = new AppsButton(dock, () => this._launcher?.toggle());
            else if (!this._launcher && effect.apps)
                effect.apps = effect.apps.destroy();
        }
    }

    _queueScan() {
        this._scanId ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            this._scanId = 0;
            for (const dock of Main.uiGroup.get_children()) {
                if (dock.name !== 'dashtodockContainer' || !dock.dash?._box || this._effects.has(dock))
                    continue;
                const effect = new DockEffect(dock, this._icon);
                effect.onGone = () => this._effects?.delete(dock);
                this._effects.set(dock, effect);
            }
            this._hookButtons();
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        this._config.destroy();
        Main.uiGroup.disconnect(this._addedId);
        if (this._scanId)
            GLib.source_remove(this._scanId);
        this._scanId = 0;
        for (const effect of [...this._effects.values()])
            effect.destroy();
        this._launcher?.destroy();
        this._corners?.destroy();
        this._widgets?.destroy();
        this._menuBar?.destroy();
        this._glass?.destroy();
        this._gtk3.destroy();
        this._bar?.destroy();
        this._bar = this._gtk3 = this._config = this._glass = this._effects = this._icon = this._corners = this._widgets = this._menuBar = this._launcher = this._look = null;
    }
}
