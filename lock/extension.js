// A Mac-style lock screen, and (as a second copy that scripts/login-screen.sh installs) login screen.
// It only moves and restyles Ubuntu's own screens: Ubuntu still asks for, reads and checks the password.
// If anything here fails, every change is undone and Ubuntu's normal screen is used.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import GnomeDesktop from 'gi://GnomeDesktop';
import St from 'gi://St';
import Gettext from 'gettext';
import * as Layout from 'resource:///org/gnome/shell/ui/layout.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const FACE_TOP = 214;       // from the bottom of the screen to the top of the round picture
const CLOCK_SPACE = 300;    // kept free for the clock
const PERSON = 116;         // width of one person in the row on the login screen
const HINT = 'Enter Password', OTHER = 'Other…';
const VERTICAL = Clutter.Orientation.VERTICAL, CENTER = Clutter.ActorAlign.CENTER;

const scale = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;
const naturalSize = actor => actor.get_preferred_size().slice(2);
const box = (x, y, w, h) => new Clutter.ActorBox({x1: Math.floor(x), y1: Math.floor(y), x2: Math.floor(x) + Math.ceil(w), y2: Math.floor(y) + Math.ceil(h)});

// Height that is not covered by the on-screen keyboard.
const freeHeight = height => height - (Main.keyboard.visible ? Main.layoutManager.keyboardBox.height : 0);
// Top of the picture and password box. Something taller, such as a list of choices, grows upwards.
const promptTop = (height, needed) => Math.max(0, Math.min(freeHeight(height) - FACE_TOP * scale(), freeHeight(height) - needed - 8 * scale()));

// Picture and name. A person without a picture gets the first letter of their name.
function makeFace(user, ring = false) {
    const face = new St.BoxLayout({style_class: 'maclock-face', orientation: VERTICAL, x_align: CENTER, x_expand: true});
    const avatar = new St.Bin({style_class: 'maclock-avatar', x_align: CENTER});
    const name = new St.Label({style_class: 'maclock-name', x_align: CENTER});
    face.add_child(ring ? ringed(avatar) : avatar);
    face.add_child(name);
    const update = () => {
        const text = user?.is_loaded ? user.get_real_name() || user.get_user_name() : '';
        const file = user?.is_loaded ? user.get_icon_file() : null;
        const picture = !!file && GLib.file_test(file, GLib.FileTest.EXISTS);
        name.text = text;
        avatar.child?.destroy();
        avatar.style = picture ? `background-image: url("${file}");` : null;
        if (picture)
            avatar.add_style_class_name('picture');
        else
            avatar.remove_style_class_name('picture');
        if (!picture) {
            avatar.child = text
                ? new St.Label({text: [...text][0].toUpperCase(), x_align: CENTER, y_align: CENTER})
                : new St.Icon({icon_name: 'avatar-default-symbolic'});
        }
    };
    user?.connectObject('notify::is-loaded', update, 'changed', update, face);
    update();
    return face;
}

// Room for a white ring around the chosen person.
const ringed = avatar => new St.Bin({style_class: 'maclock-ring', x_align: CENTER, child: avatar});

// An empty password box, shown while Ubuntu's own is not on the screen.
const makePill = (style = '') => new St.Bin({
    style_class: `maclock-pill ${style}`, x_align: CENTER,
    child: new St.Label({text: HINT, x_align: Clutter.ActorAlign.START, y_align: CENTER, x_expand: true}),
});

// Date and time over the whole main screen.
function makeClock() {
    const clock = new St.BoxLayout({style_class: 'maclock-clock', orientation: VERTICAL});
    clock.add_constraint(new Layout.MonitorConstraint({primary: true}));
    const date = new St.Label({style_class: 'maclock-date', x_align: CENTER, x_expand: true});
    const time = new St.Label({style_class: 'maclock-time', x_align: CENTER, x_expand: true});
    clock.add_child(date);
    clock.add_child(time);
    const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const wall = new GnomeDesktop.WallClock({time_only: true});
    const update = () => {
        const now = GLib.DateTime.new_now_local();
        date.text = now.format('%A, %-d %B');
        time.text = now.format(settings.get_string('clock-format') === '12h' ? '%-l:%M' : '%H:%M').trim();
    };
    wall.connect('notify::clock', update);
    settings.connectObject('changed::clock-format', update, clock);
    clock.connect('destroy', () => wall.run_dispose());
    update();
    return clock;
}

const LockLayout = GObject.registerClass(
class MacLockLayout extends Clutter.LayoutManager {
    _init(parts, failed) {
        super._init();
        this._parts = parts;
        this._failed = failed;
    }

    vfunc_get_preferred_width(_container, forHeight) {
        return this._parts.stack.get_preferred_width(forHeight);
    }

    vfunc_get_preferred_height(_container, forWidth) {
        return this._parts.stack.get_preferred_height(forWidth);
    }

    vfunc_allocate(container, area) {
        try {
            this._place(container, area);
        } catch (e) {
            this._failed(e);
        }
    }

    _place(container, area) {
        const {stack, prompt, resting, notifications, indicator, buttons} = this._parts;
        const [width, height] = area.get_size(), s = scale();
        const rtl = container.get_text_direction() === Clutter.TextDirection.RTL;

        // Not the size of "stack", which also counts Ubuntu's hidden clock.
        const [stackW, stackH] = naturalSize(prompt);
        const top = promptTop(height, stackH);
        stack.allocate(box((width - stackW) / 2, top, stackW, stackH));

        const [restW, restH] = naturalSize(resting);
        resting.allocate(box((width - restW) / 2, promptTop(height, restH), restW, restH));

        const [noteW, noteH] = naturalSize(notifications);
        const room = Math.max(0, Math.min(noteH, top - (CLOCK_SPACE + 24) * s));
        notifications.allocate(box((width - noteW) / 2, top - 24 * s - room, noteW, room));

        for (const [actor, right] of [[indicator, rtl], [buttons, !rtl]]) {
            if (!actor.visible)
                continue;
            const [w, h] = naturalSize(actor);
            actor.allocate(box(right ? width - w : 0, height - h, w, h));
        }
    }
});

// The new look of one lock or login screen, for as long as that screen exists.
class Look {
    constructor(dialog, folder, greeter) {
        this._dialog = dialog;
        this._folder = folder;
        this._undo = [];
        try {
            this._loadStyle(folder);
            dialog.add_style_class_name('maclock');
            this._undo.push(() => dialog.remove_style_class_name('maclock'));
            if (greeter)
                this._login(folder);
            else
                this._lock();
        } catch (e) {
            this.fail(e);
        }
    }

    // Back to Ubuntu's own screen.
    fail(error) {
        console.error('maclock: using the normal screen instead', error);
        for (const undo of this._undo.splice(0).reverse()) {
            try {
                undo();
            } catch (e) {
                console.error('maclock', e);
            }
        }
        this._dialog.queue_relayout();
    }

    // Kept until the screen is gone: the extension itself is turned off while the lock screen still slides away.
    _loadStyle(folder) {
        const file = folder.get_child('lock.css'), context = St.ThemeContext.get_for_stage(global.stage);
        context.get_theme().load_stylesheet(file);
        const unload = () => context.get_theme().unload_stylesheet(file);
        const id = this._dialog.connect('destroy', unload);
        this._undo.push(() => {
            this._dialog.disconnect(id);
            unload();
        });
    }

    // Runs "extra" after one of Ubuntu's functions.
    _after(object, name, extra) {
        const original = object[name];
        object[name] = (...args) => {
            const result = original.apply(object, args);
            try {
                extra(...args);
            } catch (e) {
                this.fail(e);
            }
            return result;
        };
        this._undo.push(() => delete object[name]);
    }

    // Asks "other" first. Ubuntu's function runs if that gives nothing.
    _instead(object, name, other) {
        const original = object[name];
        object[name] = (...args) => {
            let result;
            try {
                result = other(...args);
            } catch (e) {
                this.fail(e);
            }
            return result ?? original.apply(object, args);
        };
        this._undo.push(() => delete object[name]);
    }

    _add(parent, actor, index) {
        parent.insert_child_at_index(actor, index);
        this._undo.push(() => actor.destroy());
        return actor;
    }

    _set(object, values) {
        const before = Object.fromEntries(Object.keys(values).map(k => [k, object[k]]));
        Object.assign(object, values);
        this._undo.push(() => Object.assign(object, before));
    }

    // Darker edges, so white text is readable on any picture, and the login screen's own wallpaper.
    _makeBackdrop(picture = null) {
        const backdrop = new St.Widget();
        const build = () => {
            backdrop.destroy_all_children();
            for (const {x, y, width, height} of Main.layoutManager.monitors) {
                if (picture)
                    backdrop.add_child(new St.Widget({style_class: 'maclock-wallpaper', x, y, width, height, style: picture}));
                const h = Math.round(height * 0.35);
                backdrop.add_child(new St.Widget({style_class: 'maclock-top', x, y, width, height: h}));
                backdrop.add_child(new St.Widget({style_class: 'maclock-bottom', x, y: y + height - h, width, height: h}));
            }
        };
        Main.layoutManager.connectObject('monitors-changed', build, backdrop);
        build();
        return backdrop;
    }

    _followKeyboard(actor, owner) {
        Main.keyboard.connectObject('visibility-changed', () => actor.queue_relayout(), owner);
    }

    // ---- lock screen ----
    _lock() {
        const d = this._dialog, main = d._stack.get_parent();
        const backdrop = this._add(d, this._makeBackdrop(), 1); // just above the wallpaper
        this._add(d, makeClock(), 2);
        this._followKeyboard(main, backdrop);

        // Ubuntu already draws the desktop wallpaper here, only blurred.
        const blur = on => d._backgroundGroup.get_children().forEach(w => w.get_effect('blur')?.set_enabled(on));
        this._undo.push(() => blur(true));
        this._after(d, '_updateBackgroundEffects', () => blur(false));
        blur(false);

        // What you see before typing. The first key brings in Ubuntu's own box, at the same place.
        const resting = new St.BoxLayout({orientation: VERTICAL});
        resting.add_child(makeFace(d._user));
        resting.add_child(makePill());
        const layout = main.layout_manager;
        this._undo.push(() => (main.layout_manager = layout));
        this._add(main, resting, 0);
        main.layout_manager = new LockLayout({
            stack: d._stack, prompt: d._promptBox, resting, notifications: d._notificationsBox,
            indicator: d._authIndicatorButton, buttons: d._bottomButtonGroup,
        }, e => this._failSoon(e));

        const still = {scale_x: 1, scale_y: 1, translation_y: 0};
        const progress = p => {
            d._clock.visible = false; // ours is always there
            d._promptBox.set({opacity: 255, ...still});
            resting.visible = p <= 0;
        };
        this._undo.push(() => d._setTransitionProgress(d._adjustment.value));
        this._after(d, '_setTransitionProgress', progress);
        progress(d._adjustment.value);

        const dress = () => {
            if (this._dressed === d._authPrompt)
                return;
            this._dressed = d._authPrompt;
            this._prompt(d._authPrompt);
            d._authPrompt.setUser(d._user);
        };
        this._after(d, '_ensureAuthPrompt', dress);
        if (d._authPrompt)
            dress();
    }

    // Changing the layout while it is being used is not allowed, so wait a moment.
    _failSoon(error) {
        if (!this._failing)
            this._failing = GLib.idle_add_once(GLib.PRIORITY_HIGH, () => this.fail(error));
    }

    // ---- login screen ----
    _login(folder) {
        const d = this._dialog, parent = d.get_parent(), picture = folder.get_child('wallpaper.jpg');
        const backdrop = this._add(parent, this._makeBackdrop(picture.query_exists(null) ? `background-image: url("${picture.get_path()}");` : ''), 0);
        const clock = this._add(parent, makeClock(), 1);
        d.bind_property('opacity', clock, 'opacity', GObject.BindingFlags.SYNC_CREATE);
        this._followKeyboard(d, backdrop);

        const small = Main.panel.statusArea.dateMenu?.container, logo = d._logoBin;
        for (const actor of [small, logo].filter(a => a?.visible)) {
            actor.hide();
            this._undo.push(() => actor.show());
        }

        this._instead(d, '_getFixedTopActorAllocation', (area, actor) => {
            const [w, h] = naturalSize(actor);
            return box(area.x1 + (area.x2 - area.x1 - w) / 2, area.y1 + promptTop(area.y2 - area.y1, h), w, h);
        });
        this._people();
        this._prompt(d._authPrompt);
        this._onlyPerson();
    }

    // Everybody side by side, as round pictures with their names, and "Other…" for a name that is not shown.
    // Ubuntu's list keeps doing the work behind them: who is on it, the keyboard, and what a click does.
    _people() {
        const d = this._dialog, row = d._userSelectionBox, list = d._userList, other = d._notListedButton;
        this._set(row, {orientation: Clutter.Orientation.HORIZONTAL});
        this._set(list._box, {orientation: Clutter.Orientation.HORIZONTAL});
        this._set(list, {hscrollbar_policy: St.PolicyType.EXTERNAL, vscrollbar_policy: St.PolicyType.NEVER, x_expand: false});
        this._set(other, {y_align: Clutter.ActorAlign.START});

        const faces = new Map();
        const fit = () => {
            const room = Main.layoutManager.primaryMonitor.width * 0.8 - PERSON * scale();
            list.width = Math.min(list.numItems() * PERSON * scale(), Math.floor(room / PERSON / scale()) * PERSON * scale());
        };
        const show = item => {
            const face = makeFace(item.user, true);
            item._userWidget.hide();
            item.child.insert_child_at_index(face, 0);
            item.accessible_name = item.user.get_real_name() || item.user.get_user_name();
            faces.set(item, face);
            item.connect('destroy', () => faces.delete(item));
            fit();
        };
        const id = list.connect('item-added', (_, item) => show(item));
        this._undo.push(() => {
            list.disconnect(id);
            for (const [item, face] of faces) {
                face.destroy();
                item._userWidget.show();
            }
            list.width = -1;
        });
        list._items.forEach(show);
        this._after(list, 'removeUser', fit);
        Main.layoutManager.connectObject('monitors-changed', fit, faces);
        this._undo.push(() => Main.layoutManager.disconnectObject(faces));

        // Ubuntu scrolls up and down to the chosen person. This row scrolls sideways.
        const reach = (item, duration) => {
            const {x1, x2} = item.get_allocation_box(), across = list.hadjustment;
            across.ease((x1 + x2 - across.page_size) / 2, {mode: Clutter.AnimationMode.EASE_OUT_QUAD, duration});
            return true;
        };
        this._instead(list, 'scrollToItem', item => reach(item, 250));
        this._instead(list, 'jumpToItem', item => reach(item, 0));
        // The first person is chosen before the row has its size, so look again when that changes.
        let later = 0;
        const again = () => {
            later ||= GLib.idle_add_once(GLib.PRIORITY_DEFAULT, () => {
                later = 0;
                const chosen = [...list._items.values()].find(item => item.has_key_focus());
                if (chosen)
                    reach(chosen, 0);
            });
        };
        const across = list.hadjustment, ids = ['notify::page-size', 'notify::upper'].map(name => across.connect(name, again));
        const stop = () => {
            if (later)
                GLib.source_remove(later);
            later = 0;
        };
        const gone = list.connect('destroy', stop);
        this._undo.push(() => {
            ids.forEach(i => across.disconnect(i));
            list.disconnect(gone);
            stop();
        });

        const label = other.child, face = new St.BoxLayout({style_class: 'maclock-face', orientation: VERTICAL, x_align: CENTER, x_expand: true});
        face.add_child(ringed(new St.Bin({style_class: 'maclock-avatar other', x_align: CENTER, child: new St.Icon({icon_name: 'view-more-horizontal-symbolic'})})));
        face.add_child(new St.Label({style_class: 'maclock-name', text: OTHER, x_align: CENTER}));
        other.child = face;
        other.label_actor = face.get_last_child();
        this._undo.push(() => {
            other.child = label;
            other.label_actor = label;
            face.destroy();
        });

        this._instead(d, '_getCenterActorAllocation', (area, actor) => {
            if (actor !== row)
                return undefined;
            const [w, h] = naturalSize(row);
            return box(area.x1 + (area.x2 - area.x1 - w) / 2, area.y1 + promptTop(area.y2 - area.y1, h), w, h);
        });
    }

    // With one person on the computer, go straight to the password. The back button still shows the
    // list, which is where "Not listed?" is.
    _onlyPerson() {
        const d = this._dialog;
        let wentBack = -Infinity, last = -Infinity;
        const time = () => GLib.get_monotonic_time() / 1000;
        const pick = () => {
            const now = time();
            if (now - wentBack < 1000 || d._disableUserList || d._timedLoginBatch || !d._userListLoaded || d._userList.numItems() !== 1 || now - last < 2000)
                return undefined;
            last = now; // if signing in stops at once, the list is shown instead of trying for ever
            const [item] = d._userList._items.values();
            d._user = item.user;
            d._updateSessions();
            d._updateCancelButton();
            d._conflictingSessionNotification?.destroy();
            d._setUserListExpanded(false);
            d._beginVerificationForItem(item);
            return true;
        };
        // Out of the way until the pointer or the Tab key reaches it. Escape does the same.
        const back = d._authPrompt.cancelButton, alone = () => {
            if (d._userList.numItems() === 1)
                back.add_style_class_name('quiet');
            else
                back.remove_style_class_name('quiet');
        };
        this._after(d, '_updateCancelButton', alone);
        this._undo.push(() => back.remove_style_class_name('quiet'));
        alone();
        const id = d._authPrompt.connect('cancelled', () => (wentBack = time()));
        this._undo.push(() => d._authPrompt.disconnect(id));
        this._instead(d, '_showUserList', pick);
        this._after(d, '_loadUserList', () => {
            if (d._userSelectionBox.visible)
                pick();
        });
        if (d._userListLoaded && d._userSelectionBox.visible)
            pick();
    }

    // ---- Ubuntu's password box, on both screens ----
    _prompt(prompt) {
        const start = this._undo.length;
        const {_userWell: well, _entryArea: area, _nextButton: arrow, _passwordEntry: password, _textEntry: text} = prompt;
        // Ubuntu's own picture and name stay in place, hidden, because its code keeps using them.
        let person = null;
        this._undo.push(() => prompt.setUser(person));
        this._after(prompt, 'setUser', user => {
            person = user;
            const widget = well.get_child(), face = makeFace(user), avatar = face.get_first_child();
            widget.get_children().forEach(c => c.hide());
            widget.add_child(face);
            widget.x_align = CENTER;
            widget.showAvatar = () => avatar.show();
            widget.hideAvatar = () => avatar.hide();
        });
        this._set(well, {y_expand: false});
        this._set(prompt._mainBox, {x_align: CENTER});
        this._set(area, {x_expand: false});
        this._set(password, {show_peek_icon: false});

        const question = Gettext.dgettext('gnome-shell', 'Password');
        this._after(prompt, 'setQuestion', q => {
            if (q === question)
                prompt._entry.hint_text = HINT;
        });

        const chevron = arrow.icon_name;
        arrow.child = new St.Icon({gicon: Gio.FileIcon.new(this._folder.get_child('arrow-symbolic.svg'))});
        this._undo.push(() => (arrow.icon_name = chevron));

        // The arrow is only there when there is something to send.
        const typed = () => (arrow.visible = prompt._entry?.text !== '');
        for (const entry of [password, text])
            entry.clutter_text.connectObject('text-changed', typed, arrow);
        this._undo.push(() => {
            [password, text].forEach(entry => entry.clutter_text.disconnectObject(arrow));
            arrow.show();
        });
        typed();

        // Ubuntu hides its box between two questions. An empty one takes its place, so nothing blinks.
        const pill = makePill('inside');
        this._add(prompt._mainBox, pill, prompt._mainBox.get_children().indexOf(area));
        const others = [prompt._authList, prompt._authButton, prompt._webLoginDialog];
        const swap = () => {
            pill.visible = !area.visible && !others.some(o => o.visible);
            if (area.visible) {
                area.remove_transition('opacity');
                area.opacity = 255;
            }
        };
        for (const actor of [area, ...others])
            actor.connectObject('notify::visible', swap, pill);
        swap();

        // The lock screen makes a new box every time. Forget the old one.
        const mine = this._undo.slice(start);
        prompt.connect('destroy', () => (this._undo = this._undo.filter(u => !mine.includes(u))));
    }
}

export default class MacLock extends Extension {
    enable() {
        const greeter = Main.sessionMode.isGreeter, shield = Main.screenShield;
        if (!shield || this._release)
            return;
        const dress = () => {
            const dialog = shield._dialog;
            if (dialog && !dialog._maclock && (greeter || this._wanted()))
                dialog._maclock = new Look(dialog, this.dir, greeter);
        };
        // The screen may not exist yet.
        const ensure = shield._ensureUnlockDialog;
        shield._ensureUnlockDialog = (...args) => {
            const result = ensure.apply(shield, args);
            dress();
            return result;
        };
        this._release = () => delete shield._ensureUnlockDialog;
        dress();
    }

    // The lock screen goes away by itself, so its look is left alone here. GNOME sometimes forgets to call
    // this after unlocking. That does no harm: the next lock screen is dressed in the same way.
    disable() {
        this._release?.();
        this._release = null;
    }

    _wanted() {
        try {
            const [, data] = GLib.file_get_contents(GLib.build_filenamev([GLib.get_user_config_dir(), 'desktop-redesign', 'settings.json']));
            return JSON.parse(new TextDecoder().decode(data)).lockScreen !== false;
        } catch {
            return true;
        }
    }
}
