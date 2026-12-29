// Weather for one city, from OpenWeather. The API key is kept in the system
// keyring, where the Desktop Tweaks app stores it.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Secret from 'gi://Secret';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';
import {cfg} from './config.js';
import {Card} from './widget-base.js';

const EVERY = 30 * 60, RETRY = 5 * 60; // seconds
const SCHEMA = new Secret.Schema('io.local.DesktopTweaks', Secret.SchemaFlags.NONE,
    {service: Secret.SchemaAttributeType.STRING});

const ICONS = {
    '01': 'weather-clear', '02': 'weather-few-clouds', '03': 'weather-overcast', '04': 'weather-overcast',
    '09': 'weather-showers-scattered', '10': 'weather-showers', '11': 'weather-storm',
    '13': 'weather-snow', '50': 'weather-fog',
};

export class WeatherCard extends Card {
    constructor(host) {
        super(host, host.card, host.card, {orientation: Clutter.Orientation.VERTICAL});
        this._cancel = new Gio.Cancellable();
        this._session = new Soup.Session({timeout: 15});
        this._city = new St.Label();
        this._city.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._temp = new St.Label({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._icon = new St.Icon({icon_size: host.px(40), y_align: Clutter.ActorAlign.CENTER});
        this._row = new St.BoxLayout();
        this._row.add_child(this._temp);
        this._row.add_child(this._icon);
        this._text = new St.Label();
        this._detail = new St.Label({y_expand: true, y_align: Clutter.ActorAlign.END});
        for (const l of [this._text, this._detail]) {
            l.clutter_text.line_wrap = true;
            l.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        }
        for (const a of [this._city, this._row, this._text, this._detail])
            this.actor.add_child(a);
        this.message('Loading…');
        this._network = Gio.NetworkMonitor.get_default();
        this._networkId = this._network.connect('network-changed', (_, up) => {
            if (up && this._failed)
                this._later(5);
        });
        this._load();
    }

    _later(seconds) {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, seconds, () => {
            this._timer = 0;
            this._load();
            return GLib.SOURCE_REMOVE;
        });
    }

    _load() {
        const city = cfg.weatherCity.trim();
        if (!city) {
            this.message('Choose your city in Desktop Tweaks');
            return;
        }
        Secret.password_lookup(SCHEMA, {service: 'openweather'}, this._cancel, (_, res) => {
            let key = null;
            try {
                key = Secret.password_lookup_finish(res);
            } catch (e) {
                if (this._cancel.is_cancelled())
                    return;
                console.warn('macdock: keyring', e.message);
                this._fail('The keyring is locked or unavailable');
                return;
            }
            if (key)
                this._fetch(city, key);
            else
                this.message('Add your OpenWeather API key in Desktop Tweaks');
        });
    }

    _fetch(city, key) {
        const query = Object.entries({q: city, units: cfg.weatherUnits, appid: key})
            .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
        const msg = Soup.Message.new('GET', `https://api.openweathermap.org/data/2.5/weather?${query}`);
        this._session.send_and_read_async(msg, GLib.PRIORITY_LOW, this._cancel, (session, res) => {
            try {
                const bytes = session.send_and_read_finish(res);
                if (msg.status_code === 401) {
                    this._fail('API key not accepted. New keys can take a couple of hours to start working.', EVERY);
                } else if (msg.status_code === 404) {
                    this._fail(`“${city}” was not found. Try “City, IN” with a country code.`, EVERY);
                } else if (msg.status_code !== 200) {
                    this._fail('Weather is unavailable right now');
                } else {
                    this.show(JSON.parse(new TextDecoder().decode(bytes.get_data())));
                    this._failed = false;
                    this._later(EVERY);
                }
            } catch {
                if (!this._cancel.is_cancelled())
                    this._fail('No connection');
            }
        });
    }

    // Keeps showing the last weather through short outages.
    _fail(text, retry = RETRY) {
        this._failed = true;
        if (!this._shownAt || GLib.get_monotonic_time() / 1e6 - this._shownAt > 3 * 3600)
            this.message(text);
        this._later(retry);
    }

    message(text) {
        this._city.text = cfg.weatherCity.split(',')[0].trim() || 'Weather';
        this._row.hide();
        this._text.text = text;
        this._detail.text = '';
    }

    show(data) {
        const imperial = cfg.weatherUnits === 'imperial', deg = v => `${Math.round(v)}°`;
        const code = `${data.weather[0].icon}`, base = ICONS[code.slice(0, 2)] ?? 'weather-overcast';
        const night = code.endsWith('n') && ['01', '02'].includes(code.slice(0, 2)) ? '-night' : '';
        const wind = imperial ? `${Math.round(data.wind.speed)} mph` : `${Math.round(data.wind.speed * 3.6)} km/h`;
        const sky = `${data.weather[0].description}`;
        this._city.text = `${data.name}`;
        this._temp.text = deg(data.main.temp);
        this._icon.icon_name = `${base}${night}-symbolic`;
        this._text.text = sky.charAt(0).toUpperCase() + sky.slice(1);
        this._detail.text = `Feels like ${deg(data.main.feels_like)}\nHumidity ${data.main.humidity}%\nWind ${wind}`;
        this._row.show();
        this._shownAt = GLib.get_monotonic_time() / 1e6;
    }

    paint() {
        const {px} = this.host;
        this.actor.style = this.cardStyle(`padding: ${px(14)}px ${px(16)}px;`);
        this._city.style = this.font(13, 700);
        this._temp.style = this.font(42, 300);
        this._icon.style = this.font(12, 400);
        this._text.style = this.font(12, 600);
        this._detail.style = this.font(11, 500, 0.7);
    }

    destroy() {
        this._cancel.cancel();
        this._session.abort();
        this._network.disconnect(this._networkId);
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }
}
