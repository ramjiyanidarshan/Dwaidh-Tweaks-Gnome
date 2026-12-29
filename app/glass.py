#!/usr/bin/env python3
"""Writes the styles for GTK apps that depend on settings. Usage: glass.py on|off|update"""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
STORE = CONFIG / "desktop-redesign/settings.json"


def style(version, values):
    """The style for GTK 3 or 4, or nothing while glass is off."""
    if not values["glass"]:
        return ""
    tint = values["glassTint"]
    # Separate windows are never very clear: they stay readable even if the desktop effects are off.
    # Dark text needs a milkier glass, so light mode adds a little. glass.js does the same.
    window = max(tint, 60)
    names = {"@TINT@": tint, "@BLUR@": values["glassBlur"], "@WINDOW@": window, "@ALPHA@": window / 100,
             "@LIGHT@": min(95, tint + 18), "@LIGHTWINDOW@": min(95, window + 18)}
    text = (ROOT / f"files/glass{version}.css").read_text()
    for name, value in names.items():
        text = text.replace(name, str(value))
    return text


def write(values):
    for version in (3, 4):
        target = CONFIG / f"gtk-{version}.0/glass.css"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(style(version, values))



def write_dark(theme):
    """Dark colours for GTK 3 apps, or nothing for a light theme. gtk3.js does the same while the desktop runs."""
    target = CONFIG / "gtk-3.0/dark.css"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text((ROOT / "dock/gtk3-dark.css").read_text() if theme.endswith("-dark") else "/* Light theme: nothing to change. */\n")


if __name__ == "__main__":
    saved = {}
    try:
        saved = json.loads(STORE.read_text())
    except (OSError, ValueError):
        pass
    if sys.argv[1:] in (["on"], ["off"]):
        saved["glass"] = sys.argv[1] == "on"
        STORE.parent.mkdir(parents=True, exist_ok=True)
        STORE.write_text(json.dumps(saved, indent=2) + "\n")
    theme = subprocess.run(["gsettings", "get", "org.gnome.desktop.interface", "gtk-theme"], capture_output=True, text=True)
    write_dark(theme.stdout.strip().strip("'"))
    write({**json.loads((ROOT / "dock/defaults.json").read_text()), **saved})
