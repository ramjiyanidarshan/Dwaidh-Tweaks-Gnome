#!/usr/bin/env bash
# Installs Dwaidh Tweaks Gnome for your user only. It never needs sudo.
# Running it again updates the files and keeps your settings.
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"; P="${HOME:?}/.local/share/dwaidh-tweaks"
B="${XDG_STATE_HOME:-$HOME/.local/state}/dwaidh-tweaks/backup"
UPDATE=; [ "${1:-}" != --update ] || UPDATE=1   # used by the updater, which has already put the new files in place

if [ "$(id -u)" = 0 ]; then echo "Run this as yourself, without sudo."; exit 1; fi

# ---- can this computer run it? ----
if [ -z "$UPDATE" ]; then
  need=()
  for c in python3 dconf gsettings systemctl; do command -v $c >/dev/null || need+=("$c"); done
  if [ ${#need[@]} -gt 0 ]; then echo "Missing commands: ${need[*]}"; exit 1; fi
  shell="$(gnome-shell --version 2>/dev/null | grep -oE '[0-9]+' | head -1 || true)"
  if ! python3 -c 'import json,sys; sys.exit(sys.argv[1] not in json.load(open(sys.argv[2]))["shell-version"])' "${shell:-none}" "$SRC/dock/metadata.json"; then
    echo "This version is made for GNOME 51, as in Ubuntu 26.10. You have: ${shell:-no GNOME Shell}. Nothing was changed."; exit 1
  fi
  if ! gsettings list-schemas | grep -x org.gnome.shell.extensions.dash-to-dock >/dev/null; then
    echo "Ubuntu's dock was not found. This works on Ubuntu's own desktop only. Nothing was changed."; exit 1
  fi
  packages="$(python3 - <<'P'
import importlib.util
if not importlib.util.find_spec("gi"):
    print("python3-gi", end=" ")
else:
    import gi
    for name, version, package in (("Gtk", "4.0", "gir1.2-gtk-4.0"), ("Adw", "1", "gir1.2-adw-1"), ("Secret", "1", "gir1.2-secret-1"),
                                   ("Soup", "3.0", "gir1.2-soup-3.0"), ("GnomeBluetooth", "3.0", "gir1.2-gnomebluetooth-3.0"),
                                   ("GnomeDesktop", "4.0", "gir1.2-gnomedesktop-4.0"), ("Gst", "1.0", "gir1.2-gstreamer-1.0")):
        try:
            gi.require_version(name, version)
        except ValueError:
            print(package, end=" ")
P
)"
  if [ -n "$packages" ]; then
    echo "Some packages are missing. Install them, then run this again:"; echo; echo "  sudo apt install $packages"; exit 1
  fi
fi

# ---- the program's own folder ----
if [ "$SRC" != "$P" ]; then
  rm -rf "${P:?}.new"
  mkdir -p "$P.new"
  cp -r "$SRC"/{app,dock,lock,files,scripts,install.sh,uninstall.sh,VERSION,LICENSE,NOTICE} "$P.new/"
  rm -rf "${P:?}"
  mv "$P.new" "$P"
fi

# ---- the look ----
if [ -e "$B/complete" ]; then
  "$P/scripts/refresh.sh"
else
  "$P/scripts/apply.sh" >/dev/null
  "$P/scripts/finder-on.sh" >/dev/null
  "$P/scripts/shell-on.sh" >/dev/null
  python3 -B "$P/scripts/place-widgets.py"
  "$P/scripts/dock-on.sh" >/dev/null
fi
"$P/scripts/app-install.sh" >/dev/null
"$P/scripts/timer.sh"
echo "Dwaidh Tweaks $(cat "$P/VERSION") is installed. Log out and back in to see it."
echo "Change anything in the Desktop Tweaks app. Remove it all with: $P/uninstall.sh"
