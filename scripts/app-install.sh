#!/usr/bin/env bash
# Adds "Desktop Tweaks" to the app drawer. Use "app-install.sh remove" to take it out.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; ID=io.local.DesktopTweaks
L="${HOME:?}/.local/share/applications"
I="${HOME:?}/.local/share/icons/hicolor/scalable/apps"
if [ "${1:-}" = remove ]; then rm -f "${L:?}/${ID:?}.desktop" "${I:?}/${ID:?}.svg"; echo "Removed."; exit; fi
install -Dm644 "$D/app/icon.svg" "$I/$ID.svg"
mkdir -p "$L"
cat > "$L/$ID.desktop" <<F
[Desktop Entry]
Type=Application
Name=Desktop Tweaks
Comment=Adjust the dock, windows, widgets and top bar
Exec=/usr/bin/python3 -B "$D/app/tweaks.py"
Icon=$ID
Categories=Settings;GTK;
Keywords=dock;corners;clock;calendar;theme;dwaidh;
StartupNotify=true
F
echo "Added. Open Desktop Tweaks from the app drawer."
