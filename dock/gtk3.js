// GTK 3 styles cannot tell light from dark, so the dark colours live in a file of
// their own that is filled only while a dark theme is in use.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// GNOME cannot write an empty file this way, so a light theme gets a comment.
const LIGHT = '/* Light theme: nothing to change. */\n';

export class Gtk3Colours {
    constructor(dir) {
        this._source = dir.get_child('gtk3-dark.css');
        this._target = Gio.File.new_build_filenamev([GLib.get_user_config_dir(), 'gtk-3.0', 'dark.css']);
        this._settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._id = this._settings.connect('changed::gtk-theme', () => this._write());
        this._write();
    }

    _write() {
        try {
            const old = this._target.load_contents(null)[1]; // fails if the redesign was removed: leave it so
            const dark = this._settings.get_string('gtk-theme').endsWith('-dark');
            const text = dark ? this._source.load_contents(null)[1] : new TextEncoder().encode(LIGHT);
            if (new TextDecoder().decode(old) !== new TextDecoder().decode(text))
                this._target.replace_contents(text, null, false, Gio.FileCreateFlags.NONE, null);
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                console.error('macdock', e);
        }
    }

    destroy() {
        this._settings.disconnect(this._id);
    }
}
