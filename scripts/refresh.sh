#!/usr/bin/env bash
# After an update: replaces the installed files of whatever is turned on. Changes no settings.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; C="${HOME:?}/.config"
E="${HOME:?}/.local/share/gnome-shell/extensions/macdock@local"; S="$HOME/.local/share/desktop-redesign/shell-dark.css"
for v in 3 4; do [ ! -e "$C/gtk-$v.0/glass.css" ] || install -Dm644 "$D/files/gtk$v.css" "$C/gtk-$v.0/gtk.css"; done
[ ! -s "$C/gtk-4.0/finder.css" ] || install -m644 "$D/files/finder.css" "$C/gtk-4.0/finder.css"
[ ! -e "$S" ] || install -m644 "$D/files/shell-dark.css" "$S"
if [ -d "$E" ]; then
  rm -rf "${E:?}.new" "${E:?}.old"
  mkdir "$E.new"; install -m644 "$D"/dock/* "$E.new/"
  mv "$E" "$E.old"; mv "$E.new" "$E"
  rm -rf "${E:?}.old"
fi
python3 -B "$D/app/glass.py" update
