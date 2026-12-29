// Connected Bluetooth devices, each with an icon for its type and a battery ring.
import 'gi://GnomeBluetooth?version=3.0';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GnomeBluetooth from 'gi://GnomeBluetooth';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {Card} from './widget-base.js';
import {canvas, drawRing} from './widget-system.js';

const T = GnomeBluetooth.Type, ROWS = 3, LOW = 20; // percent
const V = Clutter.Orientation.VERTICAL, MIDDLE = Clutter.ActorAlign.CENTER;

// type: [name, icon]. An icon ending in .svg is one of ours.
const TYPES = {
    [T.PHONE]: ['Phone', 'phone-symbolic'],
    [T.MODEM]: ['Modem', 'network-wireless-symbolic'],
    [T.COMPUTER]: ['Computer', 'computer-symbolic'],
    [T.NETWORK]: ['Network', 'network-wireless-symbolic'],
    [T.HEADSET]: ['Headset', 'audio-headset-symbolic'],
    [T.HEADPHONES]: ['Headphones', 'audio-headphones-symbolic'],
    [T.OTHER_AUDIO]: ['Audio', 'audio-speakers-symbolic'],
    [T.SPEAKERS]: ['Speaker', 'audio-speakers-symbolic'],
    [T.KEYBOARD]: ['Keyboard', 'input-keyboard-symbolic'],
    [T.MOUSE]: ['Mouse', 'input-mouse-symbolic'],
    [T.CAMERA]: ['Camera', 'camera-photo-symbolic'],
    [T.PRINTER]: ['Printer', 'printer-symbolic'],
    [T.JOYPAD]: ['Controller', 'input-gaming-symbolic'],
    [T.TABLET]: ['Tablet', 'input-tablet-symbolic'],
    [T.VIDEO]: ['Video', 'video-display-symbolic'],
    [T.DISPLAY]: ['Display', 'video-display-symbolic'],
    [T.WEARABLE]: ['Watch', 'watch-symbolic.svg'],
};
const EARBUDS = ['Earbuds', 'earbuds-symbolic.svg'];

// Earbuds report themselves as a headset, so only the name gives them away.
export function describe(type, name) {
    if ([T.HEADSET, T.HEADPHONES, T.OTHER_AUDIO].includes(type) && /\b(ear|air|pixel|free)? ?(buds?|pods?|dopes)\d*\b(?! max)/i.test(name))
        return EARBUDS;
    return TYPES[type] ?? ['Device', 'bluetooth-symbolic'];
}

// One shared Bluetooth client, kept for the whole session.
let shared = null;
const bluetooth = () => (shared ??= new GnomeBluetooth.Client());

export class BluetoothCard extends Card {
    constructor(host) {
        super(host, host.card, host.card, {orientation: V});
        this._client = bluetooth();
        this._store = this._client.get_devices();
        this._watched = new Map();
        this._ids = [
            [this._client, this._client.connect('notify::default-adapter-powered', () => this._sync())],
            [this._client, this._client.connect('notify::default-adapter', () => this._sync())],
            [this._store, this._store.connect('items-changed', () => this._sync())],
        ];
        this._sync();
    }

    _sync() {
        const all = new Set();
        for (let i = 0; i < this._store.get_n_items(); i++)
            all.add(this._store.get_item(i));
        for (const [d, id] of this._watched) {
            if (!all.has(d)) {
                d.disconnect(id);
                this._watched.delete(d);
            }
        }
        for (const d of all) {
            if (!this._watched.has(d))
                this._watched.set(d, d.connect('notify', () => this._refresh()));
        }
        this._refresh();
    }

    // Many details can change at once, and signal strength changes all the time.
    _refresh() {
        const on = this._client.default_adapter_powered;
        const devices = on ? [...this._watched.keys()].filter(d => d.connected).map(d => {
            const name = d.alias || d.name || 'Bluetooth device', [type, icon] = describe(d.type, name);
            const known = d.battery_type === GnomeBluetooth.BatteryType.PERCENTAGE;
            return {name, type, icon, battery: known ? Math.round(d.battery_percentage) : null};
        }).sort((a, b) => a.name.localeCompare(b.name)) : [];
        const key = JSON.stringify([on, devices]);
        if (key === this._key)
            return;
        this._key = key;
        this._on = on;
        this.devices = devices;
        if (this.colors)
            this.paint();
    }

    _dial(device, size, line) {
        const {host} = this, {icon, battery} = device;
        const dial = new St.Widget({layout_manager: new Clutter.BinLayout(), x_align: MIDDLE, y_align: MIDDLE});
        dial.add_child(canvas(host, (cr, w, h) => drawRing(cr, w, h, line, (battery ?? 0) / 100,
            battery <= LOW ? this.colors.accent : this.colors.good, this.colors.text), {width: host.px(size), height: host.px(size)}));
        dial.add_child(new St.Icon({
            gicon: icon.endsWith('.svg') ? Gio.FileIcon.new(host.dir.get_child(icon)) : Gio.ThemedIcon.new(icon),
            icon_size: host.px(size * 0.46), style: this.font(12, 400),
            x_align: MIDDLE, y_align: MIDDLE, x_expand: true, y_expand: true,
        }));
        return dial;
    }

    _label(text, style, params = {}) {
        const l = new St.Label({text, style, ...params});
        l.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        return l;
    }

    paint() {
        const {px} = this.host, box = this.actor;
        box.style = this.cardStyle(`padding: ${px(14)}px;`);
        box.destroy_all_children();
        const detail = d => d.battery === null ? d.type : `${d.type} · ${d.battery}%`;
        if (this.devices.length < 2) {
            const d = this.devices[0] ?? {
                name: 'Bluetooth', type: this._on ? 'Nothing connected' : 'Off',
                icon: this._on ? 'bluetooth-symbolic' : 'bluetooth-disabled-symbolic', battery: null,
            };
            const all = new St.BoxLayout({orientation: V, x_expand: true, y_expand: true, y_align: MIDDLE});
            all.add_child(this._dial(d, 84, 7));
            all.add_child(this._label(d.name, `${this.font(13, 700)} padding-top: ${px(10)}px;`, {x_align: MIDDLE}));
            all.add_child(this._label(detail(d), this.font(12, 500, 0.75), {x_align: MIDDLE}));
            box.add_child(all);
            return;
        }
        for (const d of this.devices.slice(0, ROWS)) {
            const row = new St.BoxLayout({y_expand: true, y_align: MIDDLE, style: `spacing: ${px(10)}px;`});
            const text = new St.BoxLayout({orientation: V, x_expand: true, y_align: MIDDLE});
            text.add_child(this._label(d.name, this.font(12, 700)));
            text.add_child(this._label(detail(d), this.font(11, 500, 0.75)));
            row.add_child(this._dial(d, 40, 4));
            row.add_child(text);
            box.add_child(row);
        }
        if (this.devices.length > ROWS)
            box.add_child(this._label(`+${this.devices.length - ROWS} more`, this.font(11, 500, 0.75), {x_align: MIDDLE}));
    }

    destroy() {
        this._ids.forEach(([object, id]) => object.disconnect(id));
        for (const [d, id] of this._watched)
            d.disconnect(id);
        this._watched.clear();
    }
}
