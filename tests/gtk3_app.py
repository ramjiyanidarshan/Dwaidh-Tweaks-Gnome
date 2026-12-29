"""Opens GTK 3 windows one after another, after each theme change, and prints their colours."""
import os, subprocess, sys, time
if len(sys.argv) > 1:
    import gi; gi.require_version("Gtk", "3.0"); from gi.repository import GLib, Gtk
    w = Gtk.Window(title=sys.argv[1], default_width=420, default_height=260); h = Gtk.HeaderBar(title=sys.argv[1], show_close_button=True); w.set_titlebar(h)
    b = Gtk.Box(orientation=1, spacing=8, margin=12); l = Gtk.Label(label="Some text"); t = Gtk.TextView(); t.get_buffer().set_text("Editable text"); b.add(l); b.pack_start(t, True, True, 0); b.add(Gtk.Button(label="A button")); w.add(b); w.show_all()
    def lum(c): return round(.3 * c.red + .59 * c.green + .11 * c.blue, 2)
    def go():
        r = [(lum(x.get_style_context().get_background_color(0)), lum(x.get_style_context().get_color(0))) for x in (w, h)]; r[1] = (r[1][0], r[1][1])
        dark = sys.argv[1] == "dark"; bg, fg = r[0]; good = (bg < .2 and fg > .7) if dark else (bg > .8 and fg < .4)
        print("PASS" if good else "FAIL", "GTK 3", sys.argv[1], r, flush=True); GLib.timeout_add(int(sys.argv[2]), Gtk.main_quit); return False
    GLib.timeout_add(700, go); Gtk.main(); sys.exit()
O = os.environ["SHOT_OUT"]
for i, mode in enumerate(("light", "dark", "light", "dark")):
    subprocess.run(["gsettings", "set", "org.gnome.desktop.interface", "gtk-theme", "Yaru-blue" + ("-dark" if mode == "dark" else "")]); time.sleep(1.2)
    subprocess.run([sys.executable, __file__, mode, "1800" if i < 2 else "100"])
print("RESULT", flush=True); open(O + "/step", "w").write("end")
