"""Prints one part of your look for the login screen. login-screen.sh runs this as you, never as root.
Usage: login-look.py settings | wallpaper | font NUMBER"""
import os, re, subprocess, sys
from pathlib import Path
import gi
gi.require_version("GdkPixbuf", "2.0")
from gi.repository import GdkPixbuf, Gio

BIGGEST = 3840, 2160
ui = Gio.Settings.new("org.gnome.desktop.interface")
font = ui.get_string("font-name")


def fonts():
    """Files of your font that are in your home folder, where the login screen cannot read them."""
    family = re.sub(r"\s+[\d.]+$", "", font).split(",")[0]
    out = subprocess.run(["fc-list", f":family={family}", "file"], capture_output=True, text=True, check=False).stdout
    return sorted(f for f in (line.rstrip().rstrip(":") for line in out.splitlines()) if f.startswith(str(Path.home()) + "/"))


def wallpaper():
    bg = Gio.Settings.new("org.gnome.desktop.background")
    dark = ui.get_string("color-scheme") == "prefer-dark"
    uri = dark and bg.get_string("picture-uri-dark") or bg.get_string("picture-uri")
    path = Gio.File.new_for_uri(uri).get_path() if uri and bg.get_string("picture-options") != "none" else None
    if not path or not os.path.exists(path):
        return b""
    _, w, h = GdkPixbuf.Pixbuf.get_file_info(path)
    k = max(BIGGEST[0] / w, BIGGEST[1] / h) if w and h else 1  # still covers a 4K screen
    p = GdkPixbuf.Pixbuf.new_from_file_at_scale(path, round(w * k), round(h * k), True) if k < 1 else GdkPixbuf.Pixbuf.new_from_file(path)
    ok, data = p.apply_embedded_orientation().save_to_bufferv("jpeg", ["quality"], ["92"])
    return data if ok else b""


what = sys.argv[1]
if what == "settings":
    print("font-name", font)
    print("clock-format", ui.get_string("clock-format"))
elif what == "wallpaper":
    sys.stdout.buffer.write(wallpaper())
elif what == "font":
    found = fonts()
    if int(sys.argv[2]) < len(found):
        sys.stdout.buffer.write(Path(found[int(sys.argv[2])]).read_bytes())
