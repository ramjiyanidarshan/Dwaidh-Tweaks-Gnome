#!/usr/bin/env python3
"""Puts the widgets where the design has them, moved to suit this screen. Never replaces places you chose."""
import json
import os
from pathlib import Path

DESIGN = (1920, 1080)
ROOT = Path(__file__).resolve().parent.parent
TARGET = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "desktop-redesign/positions.json"


def screen():
    """Size of the main screen as apps see it, or the design's own size if GNOME does not say."""
    try:
        from gi.repository import Gio
        bus = Gio.bus_get_sync(Gio.BusType.SESSION)
        name = "org.gnome.Mutter.DisplayConfig"
        _, monitors, logical, _ = bus.call_sync(name, "/org/gnome/Mutter/DisplayConfig", name, "GetCurrentState",
                                                None, None, 0, 3000, None).unpack()
        _, _, scale, turned, _, ids, _ = next(m for m in logical if m[4])
        modes = next(m[1] for m in monitors if m[0] == ids[0])
        mode = next(m for m in modes if m[6].get("is-current"))
        w, h = round(mode[1] / scale), round(mode[2] / scale)
        return (h, w) if turned % 2 else (w, h)
    except Exception:  # not in a GNOME session
        return DESIGN


def places(width, height):
    if width < 1600 or height < 700:
        return None  # too small for this arrangement: the widgets then find their own places
    extra, out = width - DESIGN[0], {}
    for name, (x, y) in json.loads((ROOT / "files/positions.json").read_text()).items():
        # Left stays left, the middle stays in the middle and right stays right.
        out[name] = [x + (0 if x < 640 else extra if x > 1280 else extra // 2), y]
    return out


if __name__ == "__main__":
    spots = places(*screen())
    if spots and not TARGET.exists():
        TARGET.parent.mkdir(parents=True, exist_ok=True)
        TARGET.write_text(json.dumps(spots, indent=2) + "\n")
