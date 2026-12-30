// The apps panel: a sheet of glass over the desktop with a search box, kinds of apps and every app.
// It opens from the apps button in the dock, with Super+A and by pressing Super twice. Super once still shows the open windows.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {AppMenu} from 'resource:///org/gnome/shell/ui/appMenu.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ControlsState} from 'resource:///org/gnome/shell/ui/overviewControls.js';
import * as ParentalControls from 'resource:///org/gnome/shell/misc/parentalControlsManager.js';
import {PopupMenuManager} from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {cfg} from './config.js';
import {Glass} from './glass.js';

const WIDTH = 920, HEIGHT = 820, PADDING = 26;
const SHORTCUT = 'toggle-application-view';
const VERTICAL = Clutter.Orientation.VERTICAL, CENTER = Clutter.ActorAlign.CENTER;
const ENTER = [Clutter.KEY_Return, Clutter.KEY_KP_Enter, Clutter.KEY_ISO_Enter];

// Each app is shown under the first kind that fits. The words are the ones apps use to describe themselves.
const KINDS = [
    ['Development', ['Development', 'IDE']],
    ['Games', ['Game']],
    ['Office', ['Office']],
    ['Internet', ['Network', 'WebBrowser', 'Email', 'Chat']],
    ['Media', ['AudioVideo', 'Audio', 'Video', 'Graphics', 'Photography']],
    ['System', ['System', 'Settings', 'PackageManager', 'Monitor']],
    ['Utilities', ['Utility', 'Accessibility', 'Core']],
];
const kindOf = app => {
    const words = (app.app_info.get_categories() ?? '').split(';');
    return KINDS.find(([, own]) => own.some(w => words.includes(w)))?.[0] ?? 'Other';
};

export class Launcher {
    constructor() {
        this._system = Shell.AppSystem.get_default();
        this._parental = ParentalControls.getDefault();
        // GNOME also reports this when nothing changed, so an open panel stays as it is.
        const stale = () => this._grab ? (this._stale = true) : this._forget();
        this._system.connectObject('installed-changed', stale, this);
        this._parental.connectObject('app-filter-changed', stale, this);
        Main.overview.connectObject('showing', () => this.close(false), this);
        Main.layoutManager.connectObject('monitors-changed', () => this.close(false), this);

        this._keys = new Gio.Settings({schema_id: 'org.gnome.shell.keybindings'});
        const {NORMAL, OVERVIEW, POPUP} = Shell.ActionMode;
        this._bind(NORMAL | OVERVIEW | POPUP, () => {
            // Not over a menu or dialog that is already open.
            if (this._grab || Main.modalCount === 0 || Main.overview.visible)
                this.toggle();
        });
        this._restoreShortcut = () => {
            const {controls} = Main.overview._overview;
            this._bind(NORMAL | OVERVIEW, controls._toggleAppsPage.bind(controls));
        };
        this._replacePage();
    }

    // Everything else that leads to GNOME's own page of apps opens the panel too: pressing Super twice, Super+Alt+Up,
    // swiping up from the open windows, the "Apps" entry of the window switcher, and other programs asking for it.
    _replacePage() {
        const {overview} = Main, {controls} = overview._overview, {WINDOW_PICKER, APP_GRID} = ControlsState;
        const own = {
            _shiftState: (old, direction) => {
                if (direction === Meta.MotionDirection.UP && controls._stateAdjustment.getStateTransitionParams().finalState >= WINDOW_PICKER)
                    this.open();
                else
                    old(direction);
            },
            _onShowAppsButtonToggled: old => {
                if (controls.dash.showAppsButton.checked && !this._selecting) {
                    controls.dash.showAppsButton.checked = false;
                    this.open();
                } else {
                    old();
                }
            },
            gestureProgress: (old, progress) => old(Math.min(progress, WINDOW_PICKER)),
            gestureEnd: (old, target, ...rest) => {
                old(Math.min(target, WINDOW_PICKER), ...rest);
                if (target === APP_GRID)
                    this.open();
            },
        };
        const ownOverview = {
            show: (old, state, ...rest) => {
                if (state !== APP_GRID || this._selecting)
                    old(state, ...rest);
                else
                    this.open();
            },
            // Pointing out one app, as the software centre can ask for, still needs GNOME's page.
            selectApp: (old, id) => {
                this._selecting = true;
                try {
                    old(id);
                } finally {
                    this._selecting = false;
                }
            },
        };
        const replaced = [];
        for (const [object, methods] of [[controls, own], [overview, ownOverview]]) {
            for (const [name, run] of Object.entries(methods)) {
                const old = object[name].bind(object);
                object[name] = (...args) => run(old, ...args);
                replaced.push([object, name]);
            }
        }
        this._restorePage = () => replaced.forEach(([object, name]) => delete object[name]);
    }

    _bind(modes, run) {
        Main.wm.removeKeybinding(SHORTCUT);
        Main.wm.addKeybinding(SHORTCUT, this._keys, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, modes, run);
    }

    // Lets the Super key go from the panel to the open windows.
    _superKey(on) {
        const allowed = Main.wm._allowedKeybindings['overlay-key'] ?? Shell.ActionMode.NONE, {POPUP} = Shell.ActionMode;
        Main.wm.allowKeybinding('overlay-key', on ? allowed | POPUP : allowed & ~POPUP);
    }

    // After a change of settings.
    refresh() {
        const look = [cfg.launcherIcon, cfg.glass, cfg.glassBlur, cfg.glassTint].join();
        if (look !== this._look)
            this._forget();
        this._look = look;
    }

    // Everything is made again the next time the panel opens.
    _forget() {
        this.close(false);
        global.stage.disconnectObject(this);
        this._menu?.destroy();
        this._glass?.destroy();
        this._tiles?.forEach(tile => tile.destroy());
        this._root?.destroy();
        this._menu = this._glass = this._tiles = this._root = null;
        this._stale = false;
    }

    toggle() {
        if (this._grab)
            this.close();
        else
            this.open();
    }

    open() {
        if (this._grab)
            return;
        if (Main.overview.visible) {
            Main.overview.connectObject('hidden', () => {
                Main.overview.disconnectObject(this._waiting);
                this.open();
            }, this._waiting ??= {});
            Main.overview.hide();
            return;
        }
        if (this._stale)
            this._forget();
        if (!this._root)
            this._build();
        if (global.display.is_grabbed()) // a window is being moved
            return;
        this._root.reactive = true;
        this._root.show();
        this._grab = Main.pushModal(this._root, {actionMode: Shell.ActionMode.POPUP});
        this._superKey(true);
        Main.uiGroup.set_child_above_sibling(this._root, null);
        this._size();
        this._kind = 'All';
        this._entry.text = '';
        this._fill();
        this._entry.grab_key_focus();

        const dark = St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_DARK;
        this._panel[dark ? 'add_style_class_name' : 'remove_style_class_name']('macdock-apps-dark');
        this._glass?.update();
        this._frame.remove_all_transitions();
        this._frame.set({opacity: 0, translation_y: 14});
        this._frame.ease({opacity: 255, translation_y: 0, duration: 170, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    close(slowly = true) {
        if (!this._grab)
            return;
        this._menu?.close();
        Main.popModal(this._grab);
        this._grab = null;
        this._superKey(false);
        this._frame.remove_all_transitions();
        if (!slowly) {
            this._root.hide();
            return;
        }
        this._root.reactive = false;
        this._frame.ease({opacity: 0, translation_y: 8, duration: 120, mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => this._root?.hide()});
    }

    // ---- the panel ----
    _build() {
        this._root = new St.Widget({visible: false});
        this._root.add_constraint(new Clutter.BindConstraint({source: global.stage, coordinate: Clutter.BindCoordinate.ALL}));
        const outside = new St.Button({x_expand: true, y_expand: true});
        outside.add_constraint(new Clutter.BindConstraint({source: this._root, coordinate: Clutter.BindCoordinate.SIZE}));
        outside.connect('clicked', () => this.close());
        this._root.add_child(outside);
        this._frame = new St.Widget();
        this._root.add_child(this._frame);
        // Under the glass, because a shadow of the panel itself would show through and darken it.
        this._shadow = new St.Widget({style_class: 'macdock-apps-shadow'});
        this._frame.add_child(this._shadow);
        this._panel = new St.BoxLayout({style_class: 'macdock-apps', orientation: VERTICAL, reactive: true});
        this._frame.add_child(this._panel);

        this._entry = new St.Entry({style_class: 'macdock-apps-search', hint_text: 'Search apps', can_focus: true, x_expand: true,
            primary_icon: new St.Icon({icon_name: 'edit-find-symbolic'})});
        this._entry.clutter_text.connect('text-changed', () => this._grab && this._fill());
        const keys = this._keyboard = new Clutter.KeyController();
        keys.connect('key-press', () => this._pressed());
        this._entry.add_action_full('macdock-keys', Clutter.EventPhase.CAPTURE, keys);
        this._panel.add_child(this._entry);

        this._kinds = new St.BoxLayout({style_class: 'macdock-apps-kinds'});
        this._panel.add_child(new St.ScrollView({child: this._kinds, hscrollbar_policy: St.PolicyType.EXTERNAL, vscrollbar_policy: St.PolicyType.NEVER}));
        this._list = new St.BoxLayout({style_class: 'macdock-apps-list', orientation: VERTICAL, x_expand: true});
        this._scroll = new St.ScrollView({style_class: 'vfade', child: this._list, x_expand: true, y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, overlay_scrollbars: true});
        this._panel.add_child(this._scroll);
        Main.uiGroup.add_child(this._root);

        this._menus = new PopupMenuManager(this._root);
        if (cfg.glass) {
            this._glass = new Glass('apps', this._frame, this._panel);
            global.stage.connectObject('before-update', () => this._grab && this._glass?.follow(), this);
        }

        const infos = this._system.get_installed().filter(info => this._parental.shouldShowApp(info));
        this._apps = infos.map(info => this._system.lookup_app(info.get_id())).filter(Boolean)
            .sort((a, b) => a.get_name().localeCompare(b.get_name()));
        this._tiles = new Map(this._apps.map(app => [app.get_id(), this._tile(app)]));
        this._shown = []; // rows of tiles, as they are on the screen
        const used = new Set(this._apps.map(kindOf));
        for (const kind of ['All', ...KINDS.map(k => k[0]), 'Other'].filter(k => k === 'All' || used.has(k))) {
            const button = new St.Button({style_class: 'macdock-apps-kind', label: kind, track_hover: true});
            button.connect('clicked', () => this._choose(kind));
            this._kinds.add_child(button);
        }
    }

    // In the middle of the screen in use, clear of the top bar and the dock.
    _size() {
        const index = Main.layoutManager.currentMonitor?.index ?? Main.layoutManager.primaryIndex;
        const m = Main.layoutManager.monitors[index], s = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const top = m.y + Main.panel.height + 24 * s, bottom = m.y + m.height - 96 * s;
        const w = Math.min(WIDTH * s, m.width - 40 * s), h = Math.min(HEIGHT * s, bottom - top);
        this._frame.set_position(Math.round(m.x + (m.width - w) / 2), Math.round(top + (bottom - top - h) / 2));
        this._frame.set_size(w, h);
        this._panel.set_size(w, h);
        this._shadow.set_position(1, 1);
        this._shadow.set_size(w - 2, h - 2);
        const inner = w - 2 * PADDING * s;
        this._columns = Math.max(2, Math.floor(inner / ((cfg.launcherIcon + 76) * s)));
        this._tileWidth = Math.floor(inner / this._columns);
    }

    _tile(app) {
        const box = new St.BoxLayout({style_class: 'macdock-app-box', orientation: VERTICAL, x_expand: true});
        const icon = app.create_icon_texture(cfg.launcherIcon);
        icon.x_align = CENTER;
        box.add_child(icon);
        const name = new St.Label({style_class: 'macdock-app-name', text: app.get_name(), x_align: CENTER});
        name.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        box.add_child(name);
        const tile = new St.Button({style_class: 'macdock-app', child: box, track_hover: true, accessible_name: app.get_name(),
            button_mask: St.ButtonMask.PRIMARY | St.ButtonMask.MIDDLE | St.ButtonMask.SECONDARY});
        const dot = new St.Widget({style_class: 'macdock-app-dot', x_align: CENTER});
        box.add_child(dot);
        tile.run = fresh => this._launch(app, fresh);
        tile.app = app;
        tile.sync = () => (dot.opacity = app.state === Shell.AppState.RUNNING ? 255 : 0);
        tile.connect('clicked', (_, button) => {
            if (button === Clutter.BUTTON_SECONDARY)
                this._openMenu(tile);
            else
                tile.run(button === Clutter.BUTTON_MIDDLE);
        });
        this._selectOnHover(tile);
        return tile;
    }

    _selectOnHover(tile) {
        tile.connect('notify::hover', () => {
            // Scrolling with the keyboard moves apps under a pointer that is standing still.
            if (tile.hover && GLib.get_monotonic_time() - (this._typed ?? 0) > 400000)
                this._select(tile, false);
        });
    }

    // Puts the wanted apps on the panel.
    _fill() {
        for (const tile of this._tiles.values())
            tile.get_parent()?.remove_child(tile);
        this._list.destroy_all_children();
        this._shown = [];
        this._selected = null;
        const query = this._entry.text.trim(), kind = this._kind;
        for (const button of this._kinds.get_children())
            button.checked = !query && button.label === kind;

        if (query) {
            const usage = Shell.AppUsage.get_default();
            const found = Shell.AppSystem.search(query).flatMap(ids => ids.filter(id => this._tiles.has(id)).sort((a, b) => usage.compare(a, b)));
            const tiles = [...new Set(found)].map(id => this._tiles.get(id));
            this._heading(tiles.length ? 'Apps' : `No apps match “${query}”`);
            this._rows(tiles);
            const more = new St.Button({style_class: 'macdock-apps-more', label: `Search files, settings and more for “${query}”`, track_hover: true, x_align: Clutter.ActorAlign.START});
            more.run = () => this._searchAll(query);
            more.connect('clicked', () => more.run());
            this._selectOnHover(more);
            this._list.add_child(more);
            this._shown.push([more]);
        } else {
            if (kind === 'All') {
                const often = Shell.AppUsage.get_default().get_most_used().filter(app => this._tiles.has(app.get_id())).slice(0, this._columns);
                if (often.length === this._columns) { // half a row would look broken
                    this._heading('Suggestions');
                    this._rows(often.map(app => this._tile(app)));
                    this._list.add_child(new St.Widget({style_class: 'macdock-apps-line', x_expand: true}));
                }
            }
            this._rows(this._apps.filter(app => kind === 'All' || kindOf(app) === kind).map(app => this._tiles.get(app.get_id())));
        }
        this._scroll.vadjustment.value = 0;
        if (this._shown.length)
            this._select(this._shown[0][0], false);
    }

    _heading(text) {
        this._list.add_child(new St.Label({style_class: 'macdock-apps-heading', text}));
    }

    _rows(tiles) {
        for (let i = 0; i < tiles.length; i += this._columns) {
            const row = new St.BoxLayout(), part = tiles.slice(i, i + this._columns);
            for (const tile of part) {
                tile.width = this._tileWidth;
                tile.remove_style_pseudo_class('selected');
                tile.sync();
                row.add_child(tile);
            }
            this._list.add_child(row);
            this._shown.push(part);
        }
    }

    _choose(kind) {
        this._kind = kind;
        if (this._entry.text)
            this._entry.text = ''; // this fills the panel too
        else
            this._fill();
        this._entry.grab_key_focus();
    }

    _select(tile, reveal = true) {
        this._selected?.remove_style_pseudo_class('selected');
        this._selected = tile;
        tile.add_style_pseudo_class('selected');
        if (!reveal)
            return;
        const row = tile.get_parent() === this._list ? tile : tile.get_parent();
        const {y1, y2} = row.get_allocation_box(), bar = this._scroll.vadjustment, first = this._shown[0].includes(tile);
        const value = first ? 0 : y1 < bar.value + 30 ? y1 - 30 : y2 > bar.value + bar.page_size - 30 ? y2 - bar.page_size + 30 : bar.value;
        bar.ease(value, {duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    // ---- keyboard: the search box always has it, and the arrow keys move through the apps ----
    _pressed() {
        const [, key] = this._keyboard.get_key(), [, held] = this._keyboard.get_state();
        const ctrl = !!(held & Clutter.ModifierType.CONTROL_MASK), shift = !!(held & Clutter.ModifierType.SHIFT_MASK);
        this._typed = GLib.get_monotonic_time();
        const rtl = this._panel.get_text_direction() === Clutter.TextDirection.RTL ? -1 : 1;
        const move = {[Clutter.KEY_Left]: [0, -rtl], [Clutter.KEY_Right]: [0, rtl], [Clutter.KEY_Up]: [-1, 0], [Clutter.KEY_Down]: [1, 0]}[key];
        if (key === Clutter.KEY_Escape) {
            if (this._entry.text)
                this._entry.text = '';
            else
                this.close();
        } else if (move && !shift) {
            this._move(...move);
        } else if (key === Clutter.KEY_Tab || key === Clutter.KEY_ISO_Left_Tab) {
            const all = this._kinds.get_children().map(b => b.label), now = this._entry.text ? -1 : all.indexOf(this._kind);
            this._choose(all.at((now + (key === Clutter.KEY_Tab ? 1 : -1)) % all.length));
        } else if (ENTER.includes(key)) {
            this._selected?.run(ctrl);
        } else if (key === Clutter.KEY_Menu || key === Clutter.KEY_F10 && shift) {
            if (this._selected?.app)
                this._openMenu(this._selected, true);
        } else {
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    }

    _move(down, along) {
        const r = this._shown.findIndex(row => row.includes(this._selected));
        if (r < 0)
            return;
        let c = this._shown[r].indexOf(this._selected) + along, row = r + down;
        if (c < 0 || c >= this._shown[r].length) { // on to the next or previous row
            row += along;
            c = along > 0 ? 0 : Infinity;
        }
        const tiles = this._shown[row];
        if (tiles)
            this._select(tiles[Math.min(c, tiles.length - 1)]);
    }

    // ---- what an app can do ----
    _launch(app, fresh) {
        this.close();
        if (fresh && app.can_open_new_window())
            app.open_new_window(-1);
        else
            app.activate();
    }

    _searchAll(query) {
        this.close(false);
        Main.overview.show();
        Main.overview.searchEntry.text = query;
    }

    _openMenu(tile, keyboard = false) {
        this._select(tile);
        this._menu?.destroy();
        const menu = this._menu = new AppMenu(tile, St.Side.LEFT, {favoritesSection: true, showSingleWindows: true});
        menu.setApp(tile.app);
        menu.connect('activate', (_, item) => item === menu._toggleFavoriteItem || this.close());
        menu.connect('destroy', () => this._menu === menu && (this._menu = null));
        Main.uiGroup.add_child(menu.actor);
        this._menus.addMenu(menu);
        menu.open();
        if (keyboard)
            menu.actor.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
    }

    destroy() {
        this._forget();
        this._restoreShortcut();
        this._restorePage();
        for (const object of [this._system, this._parental, Main.overview, Main.layoutManager])
            object.disconnectObject(this);
        if (this._waiting)
            Main.overview.disconnectObject(this._waiting);
    }
}
