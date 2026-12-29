#!/usr/bin/env bash
# Makes Files (Nautilus) look and work more like Finder.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; C="$HOME/.config/gtk-4.0"; L=org.gnome.nautilus.list-view
install -Dm644 "$D/files/finder.css" "$C/finder.css"
install -Dm644 "$D/files/gtk4.css" "$C/gtk.css"
gsettings set $L use-tree-view true
gsettings set $L default-zoom-level small
gsettings set $L default-visible-columns "['name', 'date_modified', 'size', 'type']"
gsettings set $L default-column-order "['name', 'date_modified', 'size', 'type', 'owner', 'group', 'permissions', 'mime_type', 'where', 'date_modified_with_time', 'date_accessed', 'date_created', 'recency', 'starred']"
echo "On. Close and reopen Files to see it. Undo with: $D/scripts/finder-off.sh"
