#!/usr/bin/env bash
# Turns on the macOS-style top bar, menus and app drawer at next login.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"
T="$HOME/.local/share/desktop-redesign/shell-dark.css"
U="$HOME/.config/systemd/user/org.gnome.Shell@ubuntu.service.d"
install -Dm644 "$D/files/shell-dark.css" "$T"
mkdir -p "$U"
printf '[Service]\nEnvironment=G_RESOURCE_OVERLAYS=/org/gnome/shell/theme/Yaru/gnome-shell-dark.css=%s\n' "$T" > "$U/desktop-redesign.conf"
systemctl --user daemon-reload || true
echo "On. Log out and back in to see it. Undo with: $D/scripts/shell-off.sh"
