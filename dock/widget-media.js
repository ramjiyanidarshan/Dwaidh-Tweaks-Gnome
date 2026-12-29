// What is playing now, with playback buttons and the equalizer.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {MprisSource} from 'resource:///org/gnome/shell/ui/mpris.js';
import {cfg} from './config.js';
import {Card, css} from './widget-base.js';
import {LiveBars, SoundPanel} from './widget-eq.js';

const CLOSED = 104, OPEN = 262; // height in pixels, at 100% size

// One shared watcher for all media players, kept for the whole session.
let source = null;
const players = () => (source ??= new MprisSource());

// Prefers whatever is playing, then whatever is paused.
export function currentPlayer() {
    const list = players().players;
    return list.find(p => p.status === 'Playing') ?? list.find(p => p.status === 'Paused') ?? list[0] ?? null;
}

class PlayerWatcher {
    constructor(changed) {
        this._changed = changed;
        this._watched = new Map();
        const src = players();
        this._ids = ['player-added', 'player-removed'].map(s => src.connect(s, () => this._sync()));
        this._sync();
    }

    _sync() {
        const now = new Set(players().players);
        for (const [p, id] of this._watched) {
            if (!now.has(p)) {
                p.disconnect(id);
                this._watched.delete(p);
            }
        }
        for (const p of now) {
            if (!this._watched.has(p))
                this._watched.set(p, p.connect('changed', () => this._changed()));
        }
        this._changed();
    }

    destroy() {
        this._ids.forEach(id => players().disconnect(id));
        for (const [p, id] of this._watched)
            p.disconnect(id);
    }
}

export class PlayerCard extends Card {
    constructor(host) {
        super(host, host.wide, host.px(CLOSED), {orientation: Clutter.Orientation.VERTICAL});
        const V = Clutter.Orientation.VERTICAL, middle = Clutter.ActorAlign.CENTER;
        this._cover = new St.Icon({icon_size: host.px(76), y_align: middle});
        this._title = new St.Label();
        this._artist = new St.Label();
        for (const l of [this._title, this._artist])
            l.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        const text = new St.BoxLayout({orientation: V, x_expand: true, y_align: middle});
        text.add_child(this._title);
        text.add_child(this._artist);
        this._controls = new St.BoxLayout({x_expand: true, style: `spacing: ${host.px(6)}px; padding-top: ${host.px(6)}px;`});
        const button = (icon, label, act) => {
            const b = new St.Button({
                child: new St.Icon({icon_name: icon, icon_size: host.px(16)}),
                accessible_name: label, track_hover: true, can_focus: false,
            });
            b.connect('clicked', () => this._player && act(this._player));
            b.connect('notify::hover', () => this._styleButtons());
            this._controls.add_child(b);
            return b;
        };
        this._previous = button('media-skip-backward-symbolic', 'Previous', p => p.previous());
        this._play = button('media-playback-start-symbolic', 'Play or pause', p => p.playPause());
        this._next = button('media-skip-forward-symbolic', 'Next', p => p.next());
        if (cfg.showEqualizer) {
            this.bars = new LiveBars(host);
            this._controls.add_child(this.bars.actor);
            this._eq = button('org.gnome.Settings-symbolic', 'Equalizer', () => {});
            this._eq.connect('clicked', () => this._toggle());
            this._eq.child.gicon = Gio.FileIcon.new(host.dir.get_child('sliders-symbolic.svg'));
            this.panel = new SoundPanel(host);
        }
        text.add_child(this._controls);
        this._top = new St.BoxLayout({height: host.px(78)});
        this._top.add_child(this._cover);
        this._top.add_child(text);
        this.actor.add_child(this._top);
        if (this.panel)
            this.actor.add_child(this.panel.actor);
        this._watcher = new PlayerWatcher(() => {
            this.show(currentPlayer());
            this._listen();
        });
    }

    _toggle() {
        const open = !this.panel.actor.visible;
        this.panel.actor.visible = open;
        this.actor.height = this.host.px(open ? OPEN : CLOSED);
        this._styleButtons();
        this.host.resized();
    }

    // The sound is only analysed while something plays and the bars can be seen.
    _listen() {
        if (!this.bars)
            return;
        const playing = currentPlayer()?.status === 'Playing';
        if (playing && !this._checkId) {
            this._checkId = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 2, () => {
                this._listen();
                return GLib.SOURCE_CONTINUE;
            });
        } else if (!playing && this._checkId) {
            GLib.source_remove(this._checkId);
            this._checkId = 0;
        }
        if (playing && !this.host.isCovered(this.actor))
            this.bars.start();
        else
            this.bars.stop();
    }

    show(player) {
        this._player = player;
        const url = player?.trackCoverUrl;
        if (url !== this._url || !player) {
            this._url = url;
            this._cover.fallback_icon_name = 'audio-x-generic-symbolic';
            this._cover.gicon = url
                ? new Gio.FileIcon({file: Gio.File.new_for_uri(url)})
                : new Gio.ThemedIcon({name: 'audio-x-generic-symbolic'});
        }
        this._title.text = player ? player.trackTitle : 'Not playing';
        this._artist.text = player ? player.trackArtists.join(', ') : 'Start some music to see it here';
        for (const b of [this._previous, this._play, this._next])
            b.visible = !!player;
        if (this.bars)
            this.bars.actor.opacity = player ? 255 : 0;
        this._play.child.icon_name = player?.status === 'Playing'
            ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        this._previous.reactive = !!player?.canGoPrevious;
        this._next.reactive = !!player?.canGoNext;
        if (this.colors)
            this._styleButtons();
    }

    _styleButtons() {
        const {px} = this.host;
        for (const b of [this._previous, this._play, this._next, this._eq]) {
            if (!b)
                continue;
            const lit = b === this._eq && this.panel.actor.visible;
            b.style = `padding: ${px(6)}px ${px(9)}px; border-radius: ${px(14)}px; ` +
                `color: ${css(this.colors.text, b.reactive ? 1 : 0.35)}; ` +
                `background-color: ${lit || (b.hover && b.reactive) ? this.colors.faint : 'transparent'};`;
        }
    }

    paint() {
        const {px} = this.host;
        this.actor.style = this.cardStyle(`padding: ${px(12)}px ${px(13)}px; spacing: ${px(10)}px;`);
        this._top.style = `spacing: ${px(14)}px;`;
        this.bars?.paint(this.colors);
        this.panel?.paint(this.colors);
        this._cover.style = `color: ${css(this.colors.text, 0.7)};`;
        this._title.style = this.font(15, 700);
        this._artist.style = this.font(12, 500, 0.7);
        this._styleButtons();
    }

    destroy() {
        this._watcher.destroy();
        if (this._checkId)
            GLib.source_remove(this._checkId);
        this._checkId = 0;
        this.bars?.destroy();
        this.panel?.destroy();
    }
}
