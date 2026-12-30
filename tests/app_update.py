#!/usr/bin/env python3
"""The Updates page of the app, against a pretend GitHub. Run inside a hidden desktop: app_update.sh."""
import runpy
import sys
from pathlib import Path

import gi
gi.require_version("Gtk", "4.0")
from gi.repository import GLib, Gtk

root = Path(sys.argv[1])
sys.path.insert(0, str(root / "app"))
import update

release, installs = {"version": "1.0.0", "files": {}}, []
update.latest = lambda: release


def install(found):
    installs.append(found["version"])
    (root / "VERSION").write_text(found["version"] + "\n")


update.install = install


def ok(name, good, *more):
    print("PASS" if good else "FAIL", name, *(() if good else more), flush=True)


def steps():
    win = next(w for w in Gtk.Window.list_toplevels() if hasattr(w, "started_as"))
    row, button = win.version, win.update_button
    look = lambda: (row.get_title(), row.get_subtitle(), button.get_label())
    done = "Installed. Log out and back in to finish."
    ok("starts with its own version", look() == ("Version 1.0.0", "Not checked yet", "Check Now"), look())
    button.emit("clicked"); yield
    ok("nothing newer", look() == ("Version 1.0.0", "This is the newest version", "Check Now"), look())
    (root / "VERSION").write_text("1.1.0\n"); release["version"] = "1.1.0"
    button.emit("clicked"); yield
    ok("updated behind its back, then checked", look() == ("Version 1.1.0", done, "Check Now"), look())
    release["version"] = "1.2.0"
    button.emit("clicked"); yield
    ok("finds a new one", look() == ("Version 1.1.0", "Version 1.2.0 is available", "Install"), look())
    win.notify("is-active"); yield
    ok("coming back keeps the offer", look()[1:] == ("Version 1.2.0 is available", "Install"), look())
    button.emit("clicked"); yield
    ok("installs it", look() == ("Version 1.2.0", done, "Check Now") and installs == ["1.2.0"], look(), installs)
    release["version"] = "1.3.0"
    button.emit("clicked"); yield
    (root / "VERSION").write_text("1.4.0\n")
    button.emit("clicked"); yield
    ok("never goes back to an older one", look() == ("Version 1.4.0", done, "Check Now") and installs == ["1.2.0"], look(), installs)
    (root / "VERSION").write_text("1.5.0\n")
    win.notify("is-active"); yield
    ok("coming back to the window is enough", look() == ("Version 1.5.0", done, "Check Now"), look())
    (root / "VERSION").unlink()
    win.notify("is-active"); yield
    ok("survives the moment of the swap", look()[0] == "Version 1.5.0", look())
    print("done", flush=True)


def begin():
    run = steps()
    GLib.timeout_add(700, lambda: next(run, "end") != "end")
    return False


GLib.timeout_add(2500, begin)
sys.argv = [str(root / "app/tweaks.py")]
runpy.run_path(sys.argv[0], run_name="__main__")
