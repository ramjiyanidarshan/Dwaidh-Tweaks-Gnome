#!/usr/bin/env bash
# Puts Files (Nautilus) back to Ubuntu's normal look and list settings.
set -euo pipefail
[ ! -e "$HOME/.config/gtk-4.0/finder.css" ] || : > "$HOME/.config/gtk-4.0/finder.css"
for k in use-tree-view default-zoom-level default-visible-columns default-column-order; do gsettings reset org.gnome.nautilus.list-view $k; done
echo "Off. Close and reopen Files to see it."
