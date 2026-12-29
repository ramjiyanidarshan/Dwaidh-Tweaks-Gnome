// The large time, the analogue clock and the month calendar.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Card, css} from './widget-base.js';

export class TimeText extends Card {
    constructor(host) {
        super(host, -1, -1, {orientation: Clutter.Orientation.VERTICAL});
        this._time = new St.Label();
        this._date = new St.Label();
        this.actor.add_child(this._time);
        this.actor.add_child(this._date);
    }

    tick() {
        const h24 = this.host.ui.get_string('clock-format') === '24h';
        this._time.text = this.now.format(h24 ? '%H:%M' : '%-I:%M');
        this._date.text = this.now.format('%A, %-d %B');
        this.paint();
    }

    paint() {
        this._time.style = this.font(72, 700);
        this._date.style = this.font(20, 500, 0.85);
    }
}

export class ClockCard extends Card {
    constructor(host) {
        super(host, host.card, host.card);
        this._dial = new St.DrawingArea({x_expand: true, y_expand: true});
        this._dial.connect('repaint', () => this._draw());
        this.actor.add_child(this._dial);
    }

    tick() {
        this._dial.queue_repaint();
    }

    paint() {
        this.actor.style = this.cardStyle();
        this._dial.queue_repaint();
    }

    _draw() {
        const cr = this._dial.get_context(), k = this.host.k;
        const [w, h] = this._dial.get_surface_size().map(v => v / k);
        const c = this.colors, r = Math.min(w, h) / 2 - 14;
        const ink = (rgb, a = 1) => cr.setSourceRGBA(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, a);
        cr.scale(k, k);
        cr.translate(w / 2, h / 2);
        cr.setLineCap(1); // round
        for (let i = 0; i < 60; i++) {
            const hour = i % 5 === 0, a = i * Math.PI / 30;
            ink(hour && i % 15 === 0 ? c.accent : c.text, hour ? 0.95 : 0.35);
            cr.setLineWidth(hour ? 3 : 1.2);
            cr.moveTo(Math.sin(a) * (r - (hour ? 9 : 4)), -Math.cos(a) * (r - (hour ? 9 : 4)));
            cr.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
            cr.stroke();
        }
        const minute = this.now.get_minute(), hours = this.now.get_hour() % 12 + minute / 60;
        const hand = (a, length, width) => {
            cr.setLineWidth(width);
            cr.moveTo(0, 0);
            cr.lineTo(Math.sin(a) * length, -Math.cos(a) * length);
            cr.stroke();
        };
        ink(c.text);
        hand(hours * Math.PI / 6, r * 0.5, 6);
        hand(minute * Math.PI / 30, r * 0.78, 4);
        ink(c.accent);
        cr.arc(0, 0, 4.5, 0, 2 * Math.PI);
        cr.fill();
        cr.$dispose();
    }
}

export class CalendarCard extends Card {
    constructor(host) {
        super(host, host.card, host.card, {orientation: Clutter.Orientation.VERTICAL});
    }

    tick() {
        this.paint();
    }

    paint() {
        const c = this.colors, now = this.now, px = this.host.px;
        this.actor.style = this.cardStyle(`padding: ${px(13)}px ${px(12)}px;`);
        this.actor.destroy_all_children();
        const cell = (text, style) => new St.Label({
            text, width: px(22), height: px(19), y_align: Clutter.ActorAlign.CENTER,
            style: `font-size: ${px(11)}px; font-weight: 600; text-align: center; padding-top: ${px(2)}px; ${style}`,
        });
        this.actor.add_child(new St.Label({
            text: now.format('%OB').toUpperCase(),
            style: `${this.font(12, 800, 1, c.accent)} padding: 0 5px ${px(3)}px 5px;`,
        }));
        const start = Shell.util_get_week_start(); // 0 is Sunday
        const first = GLib.DateTime.new_local(now.get_year(), now.get_month(), 1, 12, 0, 0);
        const lead = (first.get_day_of_week() % 7 - start + 7) % 7;
        const days = first.add_months(1).add_days(-1).get_day_of_month();
        const names = new St.BoxLayout();
        for (let i = 0; i < 7; i++) {
            const name = first.add_days(i - lead).format('%a');
            names.add_child(cell([...name][0] ?? '', `color: ${css(c.text, 0.6)};`));
        }
        this.actor.add_child(names);
        for (let day = 1 - lead; day <= days; day += 7) {
            const row = new St.BoxLayout();
            for (let i = 0; i < 7; i++) {
                const d = day + i, weekend = [0, 6].includes((start + i) % 7);
                const today = d === now.get_day_of_month();
                row.add_child(cell(d < 1 || d > days ? '' : `${d}`, today
                    ? `color: ${css(c.onAccent)}; background-color: ${css(c.accent)}; border-radius: ${px(10)}px;`
                    : `color: ${css(c.text, weekend ? 0.6 : 1)};`));
            }
            this.actor.add_child(row);
        }
    }
}
