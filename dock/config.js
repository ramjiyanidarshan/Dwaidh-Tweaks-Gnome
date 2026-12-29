// Shared settings. defaults.json holds the starting values; the Desktop Tweaks
// app writes changes to ~/.config/desktop-redesign/settings.json.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const cfg = {};

const LIMITS = {launcherIcon: [40, 96], zoom: [10, 150], reach: [80, 320], popupDelay: [100, 1500], radius: [4, 32], widgetScale: [70, 160], barTint: [0, 90], glassBlur: [5, 60], glassTint: [20, 95]};

export class ConfigWatcher {
    constructor(dir, changed) {
        this._defaults = this._read(dir.get_child('defaults.json')) ?? {};
        this._file = Gio.File.new_build_filenamev([GLib.get_user_config_dir(), 'desktop-redesign', 'settings.json']);
        GLib.mkdir_with_parents(this._file.get_parent().get_path(), 0o700);
        this._load();
        this._monitor = this._file.monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._monitor.connect('changed', () => {
            this._timer ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
                this._timer = 0;
                this._load();
                changed();
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    _read(file) {
        try {
            return JSON.parse(new TextDecoder().decode(file.load_contents(null)[1]));
        } catch {
            return null;
        }
    }

    _load() {
        const user = this._read(this._file) ?? {};
        for (const [key, value] of Object.entries(this._defaults)) {
            let v = typeof user[key] === typeof value ? user[key] : value;
            if (LIMITS[key])
                v = Math.max(LIMITS[key][0], Math.min(LIMITS[key][1], v));
            cfg[key] = v;
        }
    }

    destroy() {
        this._monitor.cancel();
        if (this._timer)
            GLib.source_remove(this._timer);
    }
}
