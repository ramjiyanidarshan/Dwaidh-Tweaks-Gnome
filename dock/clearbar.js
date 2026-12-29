// See-through top bar. Its text turns light or dark to suit the wallpaper behind it.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {cfg} from './config.js';
import {lightText, mix, Wallpaper} from './wallpaper.js';

export class ClearBar {
    constructor() {
        Main.panel.add_style_class_name('macdock-bar');
        this._wallpaper = new Wallpaper(() => this.refresh());
        Main.layoutManager.connectObject('monitors-changed', () => this.refresh(), this);
        // GNOME replaces the bar's style whenever the app overview opens or closes.
        Main.panel.connectObject('notify::style', () => this._keep(), this);
    }

    refresh() {
        const m = Main.layoutManager.primaryMonitor;
        if (!m)
            return;
        const under = this._wallpaper.average(m.x, m.y, m.width, Main.panel.height || 32);
        const light = lightText(under), tint = light ? [12, 14, 18] : [255, 255, 255];
        // The tint is part of what the text is read against, and always helps it.
        this.light = lightText(mix(under, tint, cfg.barTint / 100));
        Main.panel[this.light ? 'remove_style_class_name' : 'add_style_class_name']('macdock-bar-black');
        this._style = `background-color: rgba(${tint.join()}, ${cfg.barTint / 100}) !important;`;
        Main.panel.set_style(this._style);
    }

    _keep() {
        const style = Main.panel.get_style() ?? '';
        if (this._style && !style.includes(this._style))
            Main.panel.set_style(`${style} ${this._style}`.trim());
    }

    destroy() {
        this._wallpaper.destroy();
        Main.layoutManager.disconnectObject(this);
        Main.panel.disconnectObject(this);
        Main.panel.set_style(null);
        Main.panel.remove_style_class_name('macdock-bar');
        Main.panel.remove_style_class_name('macdock-bar-black');
    }
}
