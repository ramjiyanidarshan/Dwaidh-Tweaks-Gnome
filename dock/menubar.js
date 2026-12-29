// Puts the date and time at the far right of the top bar, with notifications
// appearing in the same corner.
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class MenuBar {
    constructor() {
        // GNOME puts everything back when the session changes, so apply it again.
        this._id = Main.sessionMode.connect('updated', () => this._apply());
        this._apply();
    }

    _move(box, index) {
        const item = Main.panel.statusArea.dateMenu?.container;
        if (!item)
            return;
        item.get_parent()?.remove_child(item);
        if (index < 0)
            box.add_child(item);
        else
            box.insert_child_at_index(item, index);
    }

    _apply() {
        this._move(Main.panel._rightBox, -1);
        Main.messageTray.bannerAlignment = Clutter.ActorAlign.END;
    }

    destroy() {
        Main.sessionMode.disconnect(this._id);
        this._move(Main.panel._centerBox, 0);
        Main.messageTray.bannerAlignment = Clutter.ActorAlign.CENTER;
    }
}
