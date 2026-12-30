#!/usr/bin/env python3
"""Desktop Tweaks: one place to adjust the desktop redesign. Changes apply live."""
import json
import os
import subprocess
import sys
import threading
from pathlib import Path

import gi
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
gi.require_version("Secret", "1")
from gi.repository import Adw, Gio, GLib, GObject, Gtk, Secret

import glass
import update

APP_ID = "io.local.DesktopTweaks"
ROOT = Path(__file__).resolve().parent.parent
DEFAULTS = json.loads((ROOT / "dock/defaults.json").read_text())
STORE = Path(GLib.get_user_config_dir()) / "desktop-redesign/settings.json"
POSITIONS = STORE.with_name("positions.json")
EXTENSION = "macdock@local"
LOGIN = ROOT / "scripts/login-screen.sh"
NAUTILUS, NAVIGATOR = "org.gnome.Nautilus.desktop", "io.local.Navigator.desktop"
# The weather key goes in the system keyring, never in a settings file.
KEYRING = Secret.Schema.new("io.local.DesktopTweaks", Secret.SchemaFlags.NONE,
                            {"service": Secret.SchemaAttributeType.STRING})

DOCK = "org.gnome.shell.extensions.dash-to-dock"
IFACE = "org.gnome.desktop.interface"
WM = "org.gnome.desktop.wm.preferences"
SHELL = "org.gnome.shell"
FILES = "org.gnome.nautilus.preferences"
FILES_LIST = "org.gnome.nautilus.list-view"
CHOOSER = "org.gtk.gtk4.Settings.FileChooser"
FINDER = Path(GLib.get_user_config_dir()) / "gtk-4.0/finder.css"
# The redesign's own values, used by "Reset". They match apply.sh.
SYSTEM_DEFAULTS = {
    (FILES, "default-folder-viewer"): "icon-view", (FILES, "show-hidden-files"): False,
    (FILES_LIST, "use-tree-view"): True, (CHOOSER, "sort-directories-first"): True,
    (DOCK, "dash-max-icon-size"): 24, (DOCK, "background-opacity"): 0.0,
    (DOCK, "require-pressure-to-show"): True, (DOCK, "dock-fixed"): False,
    (DOCK, "intellihide-mode"): "ALL_WINDOWS",
    (IFACE, "show-battery-percentage"): True, (IFACE, "clock-show-weekday"): True,
    (IFACE, "clock-show-seconds"): True, (IFACE, "clock-format"): "12h",
    (IFACE, "color-scheme"): "prefer-dark",
    (WM, "button-layout"): ":minimize,maximize,close",
}
LEFT, RIGHT = "close,minimize,maximize:", ":minimize,maximize,close"


class Store:
    """settings.json, written shortly after the last change."""

    def __init__(self):
        self.timer = 0
        try:
            saved = json.loads(STORE.read_text())
        except (OSError, ValueError):
            saved = {}
        self.values = {k: saved[k] if type(saved.get(k)) is type(v) else v for k, v in DEFAULTS.items()}
        if not STORE.exists():
            self.save()  # also tells apply.sh to keep choices made here

    def set(self, key, value):
        if self.values[key] == value:
            return
        self.values[key] = value
        if not self.timer:
            self.timer = GLib.timeout_add(150, self.save)

    def save(self):
        self.timer = 0
        STORE.parent.mkdir(parents=True, exist_ok=True)
        tmp = STORE.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.values, indent=2) + "\n")
        os.replace(tmp, STORE)
        glass.write(self.values)
        return False


class Window(Adw.ApplicationWindow):
    def __init__(self, app):
        super().__init__(application=app, title="Desktop Tweaks", default_width=860, default_height=640)
        self.store = Store()
        self.gs = {}
        self.stack = Gtk.Stack(transition_type=Gtk.StackTransitionType.CROSSFADE)
        self.sidebar = Gtk.ListBox(css_classes=["navigation-sidebar"])
        self.sidebar.connect("row-selected", self.on_row)
        self.fill()

        reset = Gtk.Button(label="Reset to Defaults", margin_start=12, margin_end=12, margin_bottom=12)
        reset.connect("clicked", self.on_reset)
        side = Adw.ToolbarView(content=Gtk.ScrolledWindow(child=self.sidebar, vexpand=True))
        side.add_top_bar(Adw.HeaderBar())
        side.add_bottom_bar(reset)
        self.banner = Adw.Banner(button_label="Turn On")
        self.banner.connect("button-clicked", self.on_enable)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(self.banner)
        box.append(self.stack)
        main = Adw.ToolbarView(content=box)
        main.add_top_bar(Adw.HeaderBar())
        self.page = Adw.NavigationPage(title="Dock", child=main)
        self.split = Adw.NavigationSplitView(
            sidebar=Adw.NavigationPage(title="Desktop Tweaks", child=side), content=self.page,
            min_sidebar_width=200, max_sidebar_width=230)
        self.set_content(self.split)
        narrow = Adw.Breakpoint.new(Adw.BreakpointCondition.parse("max-width: 560sp"))
        narrow.add_setter(self.split, "collapsed", True)
        self.add_breakpoint(narrow)
        self.settings(SHELL).connect("changed::enabled-extensions", lambda *_: self.check_enabled())
        self.check_enabled()

    # ---- helpers -------------------------------------------------------
    def settings(self, schema):
        if schema not in self.gs:
            self.gs[schema] = Gio.Settings.new(schema)
        return self.gs[schema]

    def add_page(self, name, icon):
        page = Adw.PreferencesPage(vexpand=True)
        self.stack.add_named(page, name)
        row = Gtk.ListBoxRow(name=name)
        box = Gtk.Box(spacing=12, margin_top=8, margin_bottom=8, margin_start=6)
        box.append(Gtk.Image(icon_name=icon))
        box.append(Gtk.Label(label=name))
        row.set_child(box)
        self.sidebar.append(row)
        return page

    @staticmethod
    def group(page, title, description=None):
        g = Adw.PreferencesGroup(title=title, description=description or "")
        page.add(g)
        return g

    def switch(self, group, title, subtitle, key):
        row = Adw.SwitchRow(title=title, subtitle=subtitle, active=self.store.values[key])
        row.connect("notify::active", lambda r, _: self.store.set(key, r.get_active()))
        group.add(row)
        return row

    def gswitch(self, group, title, subtitle, schema, key):
        row = Adw.SwitchRow(title=title, subtitle=subtitle)
        self.settings(schema).bind(key, row, "active", Gio.SettingsBindFlags.DEFAULT)
        group.add(row)
        return row

    @staticmethod
    def slider(group, title, value, low, high, step, unit, changed, needs=None):
        scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, low, high, step)
        scale.set_value(value)
        scale.set_size_request(230, -1)
        scale.set_valign(Gtk.Align.CENTER)
        label = Gtk.Label(width_chars=7, xalign=1, css_classes=["dim-label", "numeric"])
        show = lambda: label.set_label(f"{round(scale.get_value())}{unit}")
        show()

        def on_change(_):
            show()
            changed(round(scale.get_value()))
        scale.connect("value-changed", on_change)
        row = Adw.ActionRow(title=title)
        row.add_suffix(scale)
        row.add_suffix(label)
        if needs:
            needs.bind_property("active", row, "sensitive", GObject.BindingFlags.SYNC_CREATE)
        group.add(row)
        return scale

    def cslider(self, group, title, key, low, high, step, unit, needs=None):
        return self.slider(group, title, self.store.values[key], low, high, step, unit,
                           lambda v: self.store.set(key, v), needs)

    @staticmethod
    def choice(group, title, subtitle, options, index, changed):
        row = Adw.ComboRow(title=title, subtitle=subtitle, model=Gtk.StringList.new(options), selected=index)
        row.connect("notify::selected", lambda r, _: changed(r.get_selected()))
        group.add(row)
        return row

    # ---- pages ---------------------------------------------------------
    def fill(self):
        dock, iface, wm = self.settings(DOCK), self.settings(IFACE), self.settings(WM)

        p = self.add_page("Dock", "view-app-grid-symbolic")
        g = self.group(p, "Dock")
        mode = 2 if dock.get_boolean("dock-fixed") else 1 if dock.get_string("intellihide-mode") == "ALWAYS_ON_TOP" else 0

        def set_mode(i):
            dock.set_boolean("dock-fixed", i == 2)
            dock.set_string("intellihide-mode", "ALWAYS_ON_TOP" if i == 1 else "ALL_WINDOWS")
        self.choice(g, "Behaviour", "What the dock does when a window needs the space",
                    ["Slide away", "Stay on top", "Reserve space"], mode, set_mode)
        self.gswitch(g, "Push to Reveal", "Push against the screen edge to bring back a hidden dock",
                     DOCK, "require-pressure-to-show")
        self.slider(g, "Icon Size", dock.get_int("dash-max-icon-size"), 24, 64, 4, " px",
                    lambda v: dock.set_int("dash-max-icon-size", v))
        self.slider(g, "Background", dock.get_double("background-opacity") * 100, 0, 100, 5, "%",
                    lambda v: dock.set_double("background-opacity", v / 100))
        g = self.group(p, "Magnification")
        on = self.switch(g, "Magnify Icons", "Icons grow under the pointer", "magnify")
        self.cslider(g, "Extra Size", "zoom", 10, 150, 5, "%", on)
        self.cslider(g, "Spread", "reach", 80, 320, 10, " px", on)
        g = self.group(p, "Popups")
        self.switch(g, "Window Previews", "Show an app's open windows when resting on its icon", "previews")
        self.switch(g, "Folders on Files", "Browse your folders when resting on the Files or Navigator icon", "filesPopup")
        self.switch(g, "Trash Contents", "List deleted items when resting on the Trash", "trashPopup")
        self.cslider(g, "Delay", "popupDelay", 100, 1500, 50, " ms")

        p = self.add_page("Apps Panel", "view-grid-symbolic")
        g = self.group(p, "Apps Panel", "Opens from the apps button in the dock, with Super+A or by pressing Super twice. "
                                        "Its glass follows the settings in Notifications &amp; Dialogs.")
        on = self.switch(g, "Floating Panel", "Off uses Ubuntu's full-screen apps", "launcher")
        self.cslider(g, "Icon Size", "launcherIcon", 40, 96, 4, " px", on)

        p = self.add_page("Windows", "focus-windows-symbolic")
        g = self.group(p, "Rounded Corners", "Turn these off if scrolling or video feels slow.")
        on = self.switch(g, "Round Every Window", "Includes browsers and other apps that draw their own frame", "corners")
        row = self.switch(g, "Round Maximised Windows", "", "roundMaximized")
        on.bind_property("active", row, "sensitive", GObject.BindingFlags.SYNC_CREATE)
        self.cslider(g, "Corner Size", "radius", 4, 32, 1, " px", on)
        g = self.group(p, "Title Bar")
        self.choice(g, "Window Buttons", "", ["Left, like macOS", "Right, like Ubuntu"],
                    0 if wm.get_string("button-layout").startswith("close") else 1,
                    lambda i: wm.set_string("button-layout", RIGHT if i else LEFT))

        p = self.add_page("Files", "folder-symbolic")
        files = self.settings(FILES)
        self.manager_group = self.group(p, "File Manager")
        self.manager = self.choice(self.manager_group, "Open Folders With", "Used by the desktop and other apps",
                                   ["Files", "Navigator"], self.current_manager(), self.set_manager)
        self.apps = Gio.AppInfoMonitor.get()  # tells us when Navigator is installed or removed
        self.apps.connect("changed", lambda _m: self.show_manager())
        self.show_manager()
        g = self.group(p, "Look", "Close and reopen Files to see a change of style.")
        row = Adw.SwitchRow(title="Finder Style", subtitle="Flat toolbar, compact sidebar and solid highlights",
                            active=FINDER.exists() and FINDER.stat().st_size > 0)
        row.connect("notify::active", lambda r, _: self.set_finder(r.get_active()))
        g.add(row)
        g = self.group(p, "Folders")
        self.choice(g, "Open Folders As", "", ["Icons", "List"], int(files.get_string("default-folder-viewer") == "list-view"),
                    lambda i: files.set_string("default-folder-viewer", "list-view" if i else "icon-view"))
        self.gswitch(g, "Expandable Folders", "Show an arrow beside folders in the list", FILES_LIST, "use-tree-view")
        self.gswitch(g, "Folders First", "Finder mixes folders and files by name", CHOOSER, "sort-directories-first")
        self.gswitch(g, "Hidden Files", "", FILES, "show-hidden-files")

        p = self.add_page("Notifications & Dialogs", "preferences-system-notifications-symbolic")
        g = self.group(p, "Glass", "Notifications, the volume popup and system dialogs change straight away. "
                                   "Apps pick up a change the next time you open them.")
        on = self.switch(g, "Glass Effect", "Blurs what is behind notifications and dialog boxes", "glass")
        self.cslider(g, "Blur", "glassBlur", 5, 60, 1, " px", on)
        self.cslider(g, "Tint", "glassTint", 20, 95, 1, "%", on)
        row = Adw.ActionRow(title="Try It", subtitle="A lower tint is clearer; a higher one is easier to read")
        for label, run in (("Notification", self.try_notification), ("Dialog", self.try_dialog)):
            button = Gtk.Button(label=label, valign=Gtk.Align.CENTER)
            button.connect("clicked", lambda _, run=run: run())
            row.add_suffix(button)
        g.add(row)

        p = self.add_page("Desktop Widgets", "x-office-calendar-symbolic")
        g = self.group(p, "Show on the Desktop")
        self.switch(g, "Time and Date", "", "showTime")
        self.switch(g, "Analogue Clock", "", "showClock")
        self.switch(g, "Calendar", "", "showCalendar")
        self.switch(g, "Weather", "", "showWeather")
        on = self.switch(g, "Now Playing", "Song, artist and playback buttons", "showPlayer")
        row = self.switch(g, "Equalizer", "Live bars and sound controls inside Now Playing", "showEqualizer")
        on.bind_property("active", row, "sensitive", GObject.BindingFlags.SYNC_CREATE)
        g = self.group(p, "System", "Updated every two seconds, only while the widget can be seen.")
        self.switch(g, "CPU", "Load, each core and temperature", "showCpu")
        self.switch(g, "Memory", "Memory and swap in use", "showMemory")
        self.switch(g, "RAM and Graphics", "Memory and each graphics card side by side", "showGraphics")
        self.switch(g, "Bluetooth", "Connected devices and their batteries", "showBluetooth")
        self.weather(p)
        g = self.group(p, "Layout", "Drag a widget anywhere on the desktop to move it.")
        self.switch(g, "Lock Positions", "Stops widgets from being moved by accident", "lockWidgets")
        row = Adw.ActionRow(title="Reset Positions", subtitle="Put every widget back where it started")
        button = Gtk.Button(label="Reset", valign=Gtk.Align.CENTER)
        button.connect("clicked", lambda _: self.reset_positions())
        row.add_suffix(button)
        g.add(row)
        self.cslider(g, "Size", "widgetScale", 70, 160, 5, "%")
        self.choice(g, "Starting Side", "For widgets you have not moved yourself",
                    ["Top left", "Top right"], int(self.store.values["widgetsRight"]),
                    lambda i: self.store.set("widgetsRight", bool(i)))

        p = self.add_page("Top Bar", "preferences-system-time-symbolic")
        g = self.group(p, "Background")
        on = self.switch(g, "Transparent", "Text turns light or dark to suit the wallpaper", "barClear")
        self.cslider(g, "Tint", "barTint", 0, 90, 1, "%", on)
        g = self.group(p, "Clock")
        self.switch(g, "Clock on the Right", "Also moves notifications to the top right", "clockRight")
        self.choice(g, "Time Format", "", ["24-hour", "12-hour"], int(iface.get_string("clock-format") == "12h"),
                    lambda i: iface.set_string("clock-format", "12h" if i else "24h"))
        self.gswitch(g, "Show Weekday", "", IFACE, "clock-show-weekday")
        self.gswitch(g, "Show Seconds", "", IFACE, "clock-show-seconds")
        g = self.group(p, "Status")
        self.gswitch(g, "Battery Percentage", "", IFACE, "show-battery-percentage")

        p = self.add_page("Lock Screen", "system-lock-screen-symbolic")
        g = self.group(p, "Lock Screen", "Ubuntu still checks your password. This only changes how it looks.")
        self.switch(g, "Mac-Style Lock Screen", "Off uses Ubuntu's own", "lockScreen")
        g = self.group(p, "Login Screen", "What you see when the computer starts. It belongs to the whole computer, "
                                          "so Ubuntu asks for your password to change it.")
        self.login = Adw.ActionRow(title="Mac-Style Login Screen")
        self.login_on, self.login_off = Gtk.Button(valign=Gtk.Align.CENTER), Gtk.Button(label="Remove", valign=Gtk.Align.CENTER)
        self.login_on.connect("clicked", lambda _: self.set_login("on"))
        self.login_off.connect("clicked", lambda _: self.set_login("off"))
        self.login.add_suffix(self.login_off)
        self.login.add_suffix(self.login_on)
        g.add(self.login)
        self.show_login()

        p = self.add_page("Appearance", "applications-graphics-symbolic")
        g = self.group(p, "Style", "The redesigned colours are made for dark mode. Light mode uses Ubuntu's own look.")
        self.choice(g, "Mode", "", ["Dark", "Light"], int(iface.get_string("color-scheme") != "prefer-dark"), self.set_mode)
        row = Adw.ActionRow(title="Wallpaper", subtitle="The desktop clock and calendar adapt their colours to it",
                            activatable=True)
        row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        row.connect("activated", self.open_wallpaper)
        g.add(row)

        p = self.add_page("Updates", "software-update-available-symbolic")
        g = self.group(p, "Dwaidh Tweaks Gnome", "New versions come from the project's releases on GitHub.")
        self.started_as = update.current()
        self.version = Adw.ActionRow(title=f"Version {self.started_as}", subtitle="Not checked yet")
        self.update_button = Gtk.Button(label="Check Now", valign=Gtk.Align.CENTER)
        self.update_button.connect("clicked", lambda _: self.on_update())
        self.version.add_suffix(self.update_button)
        g.add(self.version)
        self.found = None
        self.connect("notify::is-active", lambda *_: self.show_version())
        self.switch(g, "Update Automatically", "Checks once a day, installs new versions and tells you", "autoUpdate")
        row = Adw.ActionRow(title="What Is New", subtitle="Opens the list of releases in your browser", activatable=True)
        row.add_suffix(Gtk.Image(icon_name="go-next-symbolic"))
        row.connect("activated", lambda _: Gtk.UriLauncher.new(f"https://github.com/{update.REPO}/releases").launch(self, None, None))
        g.add(row)

    # ---- login screen --------------------------------------------------
    def show_login(self, problem=None):
        state = subprocess.run([str(LOGIN), "status"], capture_output=True, text=True, check=False).stdout.strip()
        self.login.set_subtitle(problem or {"on": "Uses the wallpaper you had when you set it up",
                                            "old": "A newer design is ready"}.get(state, "Uses Ubuntu's own"))
        self.login_on.set_label({"on": "Use Current Wallpaper", "old": "Update"}.get(state, "Set Up"))
        self.login_off.set_visible(state in ("on", "old"))
        for button in (self.login_on, self.login_off):
            button.set_sensitive(True)

    def set_login(self, turn):
        for button in (self.login_on, self.login_off):
            button.set_sensitive(False)
        self.login.set_subtitle("Working…")

        def done(process, result):
            _, out, _ = process.communicate_utf8_finish(result)
            code = process.get_exit_status() if process.get_if_exited() else 1
            # 126 and 127: you closed the password window, or it was not accepted
            lines = (out or "").strip().splitlines()
            self.show_login(None if code == 0 else "Nothing was changed" if code in (126, 127) else (lines or ["Something went wrong"])[-1])
        try:
            Gio.Subprocess.new(["pkexec", str(LOGIN), turn], Gio.SubprocessFlags.STDOUT_PIPE).communicate_utf8_async(None, None, done)
        except GLib.Error as e:
            self.show_login(e.message)

    # ---- updates -------------------------------------------------------
    def show_version(self):
        """The daily check can install a new version while this window is open. Says so, and returns True."""
        try:
            now = update.current()
        except OSError:
            return False  # being replaced at this very moment
        if now == self.started_as:
            return False
        self.version.set_title(f"Version {now}")
        if not self.found or update.number(self.found["version"]) <= update.number(now):
            self.found = None
            self.version.set_subtitle("Installed. Log out and back in to finish.")
            self.update_button.set_label("Check Now")
        return True

    def on_update(self):
        """The button first checks, and then becomes "Install" if there is something new."""
        row, button, found = self.version, self.update_button, self.found
        button.set_sensitive(False)
        row.set_subtitle(f"Installing {found['version']}…" if found else "Checking…")

        def work():
            try:
                # Somebody else may have installed it since it was found.
                if found and update.number(found["version"]) > update.number(update.current()):
                    update.install(found)
                result, error = None if found else update.available(), None
            except update.UpdateError as e:
                result, error = None, str(e)
            except Exception as e:  # never leave the button stuck
                result, error = None, f"Something went wrong: {e}"
            GLib.idle_add(done, result, error)

        def done(result, error):
            button.set_sensitive(True)
            self.found = None if error else result
            if error:
                row.set_subtitle(error)
            elif result:
                row.set_subtitle(f"Version {result['version']} is available")
            elif not self.show_version():
                row.set_subtitle("This is the newest version")
            button.set_label("Install" if self.found else "Check Now")
            return False
        threading.Thread(target=work, daemon=True).start()

    def weather(self, page):
        g = self.group(page, "Weather", "Uses OpenWeather. Your city and key are sent only to openweathermap.org.")
        city = Adw.EntryRow(title="City, for example: Pune, IN", text=self.store.values["weatherCity"], show_apply_button=True)
        city.connect("apply", lambda r: self.store.set("weatherCity", r.get_text().strip()))
        g.add(city)
        key = Adw.PasswordEntryRow(title="API Key", show_apply_button=True)
        g.add(key)
        self.choice(g, "Units", "", ["Celsius", "Fahrenheit"], int(self.store.values["weatherUnits"] == "imperial"),
                    lambda i: self.store.set("weatherUnits", "imperial" if i else "metric"))
        attributes = {"service": "openweather"}

        def looked_up(_, result):
            try:
                if Secret.password_lookup_finish(result):
                    key.set_title("API Key (saved, type a new one to replace it)")
            except GLib.Error:
                pass  # locked keyring: saving will ask to unlock it
        Secret.password_lookup(KEYRING, attributes, None, looked_up)

        def saved(_, result):
            try:
                Secret.password_store_finish(result)
            except GLib.Error as e:
                self.message("Could not Save the Key", e.message)
                return
            key.set_text("")
            key.set_title("API Key (saved)")
            self.store.set("weatherStamp", self.store.values["weatherStamp"] + 1)

        def apply(row):
            if text := row.get_text().strip():
                Secret.password_store(KEYRING, attributes, Secret.COLLECTION_DEFAULT,
                                      "OpenWeather key for the desktop widget", text, None, saved)
        key.connect("apply", apply)

    @staticmethod
    def folder_app(name):
        return next((a for a in Gio.AppInfo.get_all_for_type("inode/directory") if a.get_id() == name), None)

    @staticmethod
    def current_manager():
        now = Gio.AppInfo.get_default_for_type("inode/directory", False)
        return int(bool(now) and now.get_id() == NAVIGATOR)

    def show_manager(self):
        """The choice only makes sense, and only appears, while Navigator is installed."""
        self.manager_group.set_visible(self.folder_app(NAVIGATOR) is not None)
        self.manager.set_selected(self.current_manager())

    def set_manager(self, i):
        if i == self.current_manager():
            return
        app = self.folder_app((NAUTILUS, NAVIGATOR)[i])
        try:
            if app:
                app.set_as_default_for_type("inode/directory")
        except GLib.Error as e:
            self.message("Could not Change the File Manager", e.message)

    @staticmethod
    def set_finder(on):
        FINDER.parent.mkdir(parents=True, exist_ok=True)
        FINDER.write_text((ROOT / "files/finder.css").read_text() if on else "")

    def try_notification(self):
        n = Gio.Notification.new("Glass Notification")
        n.set_body("This is how notifications look now.")
        self.get_application().send_notification("glass", n)

    def try_dialog(self):
        # Apps read their styles once, when they open. Load the current ones here so the example is right.
        if not hasattr(self, "example"):
            self.example = Gtk.CssProvider()
            Gtk.StyleContext.add_provider_for_display(self.get_display(), self.example, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1)
        self.example.load_from_string(glass.style(4, self.store.values) or
                                      "dialog-host > dialog:not(.osd) sheet { background-color: var(--dialog-bg-color); backdrop-filter: none; }")
        self.message("Glass Dialog", "This is how dialog boxes look now.")

    def reset_positions(self):
        POSITIONS.unlink(missing_ok=True)
        self.store.set("layoutStamp", self.store.values["layoutStamp"] + 1)

    def set_mode(self, light):
        s = self.settings(IFACE)
        for key in ("gtk-theme", "icon-theme"):
            base = s.get_string(key).removesuffix("-dark")  # keeps your accent colour
            s.set_string(key, base if light else base + "-dark")
        glass.write_dark(s.get_string("gtk-theme"))
        s.set_string("color-scheme", "default" if light else "prefer-dark")

    # ---- actions -------------------------------------------------------
    def on_row(self, _, row):
        if row:
            self.stack.set_visible_child_name(row.get_name())
            if hasattr(self, "split"):
                self.page.set_title(row.get_name())
                self.split.set_show_content(True)

    def select(self, name):
        i = 0
        while (row := self.sidebar.get_row_at_index(i)):
            if row.get_name() == name:
                self.sidebar.select_row(row)
            i += 1

    def open_wallpaper(self, _):
        try:
            Gio.Subprocess.new(["gnome-control-center", "background"], Gio.SubprocessFlags.NONE)
        except GLib.Error as e:
            self.message("Could not open Settings", e.message)

    def message(self, heading, body):
        d = Adw.AlertDialog(heading=heading, body=body)
        d.add_response("ok", "OK")
        d.present(self)

    def check_enabled(self):
        s = self.settings(SHELL)
        installed = (Path(GLib.get_user_data_dir()) / "gnome-shell/extensions" / EXTENSION / "extension.js").exists()
        on = EXTENSION in s.get_strv("enabled-extensions")
        self.banner.set_title("The dock effects, rounded corners, widgets and clock position are turned off"
                              if installed else "Run install.sh again to install the desktop effects")
        self.banner.set_button_label("Turn On" if installed else None)
        self.banner.set_revealed(not on or not installed)

    def on_enable(self, _):
        s = self.settings(SHELL)
        s.set_strv("disabled-extensions", [x for x in s.get_strv("disabled-extensions") if x != EXTENSION])
        s.set_strv("enabled-extensions", [x for x in s.get_strv("enabled-extensions") if x != EXTENSION] + [EXTENSION])

    def on_reset(self, _):
        d = Adw.AlertDialog(heading="Reset All Tweaks?", body="Every setting in this app returns to the redesign's defaults.")
        d.add_response("cancel", "Cancel")
        d.add_response("reset", "Reset")
        d.set_response_appearance("reset", Adw.ResponseAppearance.DESTRUCTIVE)
        d.set_close_response("cancel")
        d.connect("response", lambda _, r: r == "reset" and self.reset())
        d.present(self)

    def reset(self):
        self.set_mode(False)
        self.set_finder(True)
        for (schema, key), value in SYSTEM_DEFAULTS.items():
            s = self.settings(schema)
            s.set_value(key, GLib.Variant(s.get_value(key).get_type_string(), value))
        # Keep the weather details and update choice, and count up so the desktop redraws.
        keep = {k: self.store.values[k] for k in ("weatherCity", "weatherUnits", "weatherStamp", "autoUpdate")}
        stamp = self.store.values["layoutStamp"] + 1
        POSITIONS.unlink(missing_ok=True)
        self.store.values = {**DEFAULTS, **keep, "layoutStamp": stamp}
        self.store.save()
        # Rebuild the pages so every control shows its new value.
        current = self.stack.get_visible_child_name()
        self.sidebar.remove_all()
        while (child := self.stack.get_first_child()):
            self.stack.remove(child)
        self.fill()
        self.select(current)


class App(Adw.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID)

    def do_activate(self):
        win = self.get_active_window()
        if not win:
            win = Window(self)
            win.select("Dock")
        win.present()

    def do_shutdown(self):
        for win in self.get_windows():
            if win.store.timer:
                GLib.source_remove(win.store.timer)
                win.store.save()
        Adw.Application.do_shutdown(self)


if __name__ == "__main__":
    GLib.set_prgname(APP_ID)
    sys.exit(App().run(sys.argv))
