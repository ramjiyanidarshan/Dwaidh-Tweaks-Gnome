"""A window that opens each kind of dialog when the test asks for it."""
import os, subprocess, sys
import gi
v = "3.0" if "gtk3" in sys.argv else "4.0"
gi.require_version("Gtk", v)
from gi.repository import GLib, Gtk
if v == "3.0":
    d = Gtk.MessageDialog(message_type=Gtk.MessageType.QUESTION, buttons=Gtk.ButtonsType.OK_CANCEL, text="GTK 3 message", secondary_text="Replace the file that is already there?")
    d.connect("response", lambda *_: Gtk.main_quit()); d.show_all(); Gtk.main(); sys.exit()
gi.require_version("Adw", "1")
from gi.repository import Adw
O = os.environ["SHOT_OUT"]
app = Adw.Application(application_id="io.test.Glass"); GLib.set_prgname("io.test.Glass"); state = {"n": 0, "d": None}
def alert():
    d = Adw.AlertDialog(heading="Delete “Holiday photos”?", body="This moves 24 items to the Trash. You can put them back later.")
    d.add_response("no", "Cancel"); d.add_response("yes", "Delete"); d.set_response_appearance("yes", Adw.ResponseAppearance.DESTRUCTIVE); return d
def about(): return Adw.AboutDialog(application_name="Glass Test", developer_name="Test", version="1.0", application_icon="user-home", comments="x", developers=["A"])
def poll():
    open(O + "/ready", "w").write(str(state["n"] if state["d"] and state["d"].get_mapped() else 0))
    n = 0
    try: n = int(open(O + "/step").read())
    except (OSError, ValueError): pass
    if n > state["n"]:
        state["n"] = n
        if state["d"]: state["d"].force_close()
        w = state["w"]; state["d"] = None
        if n in (1, 2): state["d"] = (alert, about)[n - 1](); GLib.timeout_add(300, lambda d: d.present(w) and False, state["d"])
        if n == 3:
            m = Gtk.MessageDialog(transient_for=w, modal=True, text="GTK 4 message window", secondary_text="This dialog is a window of its own."); m.add_button("Cancel", 0); m.add_button("OK", 1); m.present()
            subprocess.Popen([sys.executable, __file__, "gtk3"])
    return True
def start(a):
    w = Adw.ApplicationWindow(application=a, title="Glass", default_width=900, default_height=620)
    v = Adw.ToolbarView(); v.add_top_bar(Adw.HeaderBar()); f = Gtk.FlowBox(max_children_per_line=6, min_children_per_line=6)
    for i in range(36):
        b = Gtk.Button(label=f"Item {i}", height_request=80); b.add_css_class(("suggested-action", "destructive-action", "flat")[i % 3]); f.append(b)
    state["w"] = w; v.set_content(f); w.set_content(v); w.present(); GLib.timeout_add(100, poll)
app.connect("activate", start); app.run([])
