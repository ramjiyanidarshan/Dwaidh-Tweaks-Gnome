#!/usr/bin/env bash
# Puts back the settings and files recorded by apply.sh.
set -euo pipefail
H="$(cd "$(dirname "$0")" && pwd)"; B="${XDG_STATE_HOME:-$HOME/.local/state}/dwaidh-tweaks/backup"
[ -e "$B/complete" ] || { echo "No backup found."; exit 1; }
while IFS='|' read -r k v; do
  if [ -n "$v" ]; then dconf write "$k" "$v"; else dconf reset "$k"; fi
done < "$B/settings"
while IFS='|' read -r n t; do
  if [ -e "$B/files/$n" ]; then cp -a "$B/files/$n" "$t"; else rm -f "${t:?}"; fi
done < "$B/filelist"
"$H/finder-off.sh"
rm -f "$HOME/.config/gtk-4.0/finder.css" "$HOME"/.config/gtk-{3,4}.0/glass.css "$HOME/.config/gtk-3.0/dark.css"
"$H/shell-off.sh"
"$H/dock-off.sh"
"$H/app-install.sh" remove
rm -f "$HOME/.config/desktop-redesign/"{settings,positions,eq}.json
echo "Restored."
