#!/usr/bin/env bash
# Turns on glass notifications and dialog boxes. Adjust them in Desktop Tweaks.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"
install -Dm644 "$D/files/gtk4.css" "$HOME/.config/gtk-4.0/gtk.css"
install -Dm644 "$D/files/gtk3.css" "$HOME/.config/gtk-3.0/gtk.css"
[ -e "$HOME/.config/gtk-4.0/finder.css" ] || : > "$HOME/.config/gtk-4.0/finder.css"
python3 -B "$D/app/glass.py" on
"$D/scripts/dock-on.sh"
