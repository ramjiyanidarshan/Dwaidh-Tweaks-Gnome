#!/usr/bin/env bash
# Turns on the desktop part (dock, widgets, top bar) and the lock screen at next login.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"
for part in macdock:dock maclock:lock; do
  ID="${part%:*}@local"; T="$HOME/.local/share/gnome-shell/extensions/$ID"
  mkdir -p "$T"
  install -m644 "$D/${part#*:}"/* "$T/"
  python3 -B "$D/scripts/extension.py" on "$ID"
done
[ "$(gsettings get org.gnome.shell disable-user-extensions)" = false ] || echo "Note: user extensions are switched off in GNOME, so this will not load."
echo "On. Log out and back in to see it. Undo with: $D/scripts/dock-off.sh"
