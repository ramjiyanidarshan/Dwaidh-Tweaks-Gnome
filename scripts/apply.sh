#!/usr/bin/env bash
# Applies the look. Your old settings are recorded first, for uninstall.sh.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; B="${XDG_STATE_HOME:-$HOME/.local/state}/dwaidh-tweaks/backup"
WP="$HOME/.local/share/backgrounds/dark-minimal.png"
I=/org/gnome/desktop/interface; BG=/org/gnome/desktop/background
DK=/org/gnome/shell/extensions/dash-to-dock
# Ubuntu's terminal keeps its colours in a profile, and may not be installed.
PT="$(gsettings get org.gnome.Ptyxis default-profile-uuid 2>/dev/null | tr -d "'" || true)"
SET=(
"$I/color-scheme|'prefer-dark'"
"$I/accent-color|'orange'"
"$I/gtk-theme|'Yaru-dark'"
"$I/icon-theme|'Yaru-dark'"
"$BG/picture-uri|'file://$WP'"
"$BG/picture-uri-dark|'file://$WP'"
"$BG/primary-color|'#0b0d10'"
"$BG/picture-options|'zoom'"
"$DK/dock-position|'BOTTOM'"
"$DK/extend-height|false"
"$DK/dock-fixed|false"
"$DK/autohide|true"
"$DK/intellihide|true"
"$DK/intellihide-mode|'ALL_WINDOWS'"
"$DK/dash-max-icon-size|24"
"$DK/custom-background-color|true"
"$DK/background-color|'#2a2e36'"
"$DK/transparency-mode|'FIXED'"
"$DK/background-opacity|0.0"
"$DK/show-mounts|false"
"$DK/show-apps-at-top|true"
"$DK/show-trash|true"
"$DK/running-indicator-style|'DOT'"
"/org/gnome/desktop/wm/preferences/button-layout|':minimize,maximize,close'"
"$I/clock-show-weekday|true"
"$I/clock-show-seconds|true"
"$I/clock-format|'12h'"
"$I/show-battery-percentage|true"
"/org/gnome/shell/extensions/ding/start-corner|'top-right'"
"/org/gnome/shell/extensions/ding/icon-size|'tiny'"
)
[ -z "$PT" ] || SET+=("/org/gnome/Ptyxis/Profiles/$PT/palette|'dark-minimal'")
FILES=(
"gtk4.css|$HOME/.config/gtk-4.0/gtk.css"
"gtk3.css|$HOME/.config/gtk-3.0/gtk.css"
"dark-minimal.palette|$HOME/.local/share/org.gnome.Ptyxis/palettes/dark-minimal.palette"
"dark-minimal.png|$WP"
)
FIRST=
if [ ! -e "$B/complete" ]; then
  FIRST=1
  mkdir -p "$B/files"; : > "$B/settings"; : > "$B/filelist"
  for s in "${SET[@]}"; do k="${s%%|*}"; echo "$k|$(dconf read "$k")" >> "$B/settings"; done
  for f in "${FILES[@]}"; do n="${f%%|*}"; t="${f#*|}"
    if [ -e "$t" ]; then cp -a "$t" "$B/files/$n"; fi; echo "$n|$t" >> "$B/filelist"; done
  touch "$B/complete"
fi
# Settings added after the first run: record their old value once too.
for s in "${SET[@]}"; do k="${s%%|*}"
  grep -qF "$k|" "$B/settings" || echo "$k|$(dconf read "$k")" >> "$B/settings"; done
for f in "${FILES[@]}"; do install -Dm644 "$D/files/${f%%|*}" "${f#*|}"; done
[ -e "$HOME/.config/gtk-4.0/finder.css" ] || : > "$HOME/.config/gtk-4.0/finder.css"
# After the first run, leave alone anything you may have changed in Settings or Desktop Tweaks.
KEEP="picture-options dock-position clock-show-seconds clock-format start-corner icon-size palette dock-fixed intellihide-mode dash-max-icon-size background-opacity show-battery-percentage clock-show-weekday button-layout color-scheme gtk-theme icon-theme accent-color picture-uri picture-uri-dark primary-color"
for s in "${SET[@]}"; do k="${s%%|*}"
  if [ -z "$FIRST" ] && [[ " $KEEP " == *" ${k##*/} "* ]]; then continue; fi
  dconf write "$k" "${s#*|}"
done
python3 -B "$D/app/glass.py" update
echo "Applied. Undo with: $D/uninstall.sh"
