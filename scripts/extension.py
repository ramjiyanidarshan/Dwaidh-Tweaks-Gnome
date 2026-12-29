"""Turns one of our extensions on or off in GNOME's list. Usage: extension.py on|off UUID"""
import sys
from gi.repository import Gio
s = Gio.Settings.new("org.gnome.shell")
turn, uuid = sys.argv[1:]
s.set_strv("enabled-extensions", [x for x in s.get_strv("enabled-extensions") if x != uuid] + [uuid] * (turn == "on"))
if turn == "on":
    s.set_strv("disabled-extensions", [x for x in s.get_strv("disabled-extensions") if x != uuid])
Gio.Settings.sync()
