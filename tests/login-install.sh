#!/usr/bin/env bash
# Tests scripts/login-screen.sh without root: in a private view of the system, with copies of the three folders it changes.
# Usage: login-install.sh WORKDIR
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; W="$(mkdir -p "${1:?Give a folder to work in}" && cd "$1" && pwd)"
[ -z "$(ls -A "$W")" ] || { echo "$W is not empty."; exit 1; }
real() { find /usr/share/gdm /usr/share/gnome-shell/extensions /usr/local/share/fonts -maxdepth 2 -printf "%p %s %t\n" | sort; }
real > "$W/real-before"
# Stand-ins for what needs the real root: changing user, and GDM's own settings script.
printf '#!/bin/sh\nshift 3; exec "$@"\n' > "$W/runuser"
printf '#!/bin/sh\n[ ! -e "%s/refuse" ] || exit 1\nexec dconf compile "%s/compiled" /usr/share/gdm/dconf\n' "$W" "$W" > "$W/generate-config"
chmod +x "$W/runuser" "$W/generate-config"
cat > "$W/inside.sh" <<'X'
set -uo pipefail
ok() { if eval "$2"; then echo "PASS $1"; else echo "FAIL $1"; fi; }
S="$D/scripts/login-screen.sh"; T=/usr/share/gnome-shell/extensions/macgreeter@local; C=/usr/share/gdm/dconf/95-dwaidh-tweaks; F=/usr/local/share/fonts/dwaidh-tweaks
list() { ls -R /usr/share/gdm /usr/share/gnome-shell/extensions /usr/local/share/fonts | cksum; }
before="$(list)"; ok "starts off" '[ "$("$S" status)" = off ]'
ok "refuses without a user" '! SUDO_USER= "$S" on >/dev/null && [ "$(list)" = "$before" ]'
export SUDO_USER="$ME"; "$S" on; ok "turns on" '[ "$("$S" status)" = on ]'
ok "login screen only" 'python3 -c "import json;m=json.load(open(\"$T/metadata.json\"));assert m[\"session-modes\"]==[\"gdm\"] and m[\"uuid\"]==\"macgreeter@local\""'
ok "wallpaper is a readable picture" 'file "$T/wallpaper.jpg" | grep -q JPEG && [ -z "$(find "$T" "$C" ! -perm -o+r)" ] && [ -z "$(find "$T" "$C" -perm /022)" ]'
file "$T/wallpaper.jpg" | grep -oE '[0-9]{3,}x[0-9]{3,}'; cat "$C"; ls "$F" 2>/dev/null
printf 'user-db:none\nfile-db:%s/compiled\n' "$W" > "$W/profile"
ok "settings reach the login screen" 'DCONF_PROFILE="$W/profile" dconf read /org/gnome/shell/enabled-extensions | grep -q macgreeter@local && [ "$(DCONF_PROFILE="$W/profile" dconf read /org/gnome/desktop/lockdown/disable-command-line)" = true ]'
"$S" on >/dev/null; ok "twice is fine" '[ "$("$S" status)" = on ]'
echo '//' >> "$T/extension.js"; ok "notices an older design" '[ "$("$S" status)" = old ]'
"$S" off; ok "off removes everything" '[ "$(list)" = "$before" ] && [ "$("$S" status)" = off ]'
touch "$W/refuse"; ! "$S" on; ok "takes itself back if GDM refuses" '[ "$(list)" = "$before" ]'
X
mkdir "$W/sys"; cp -rL /usr/share/gdm "$W/sys/gdm"; cp -r /usr/share/gnome-shell/extensions "$W/sys/extensions"; cp -r /usr/local/share/fonts "$W/sys/fonts"
rm -rf "${W:?}/sys/extensions/macgreeter@local" "${W:?}/sys/gdm/dconf/95-dwaidh-tweaks" "${W:?}/sys/fonts/dwaidh-tweaks" # start clean, even if this computer has it
bwrap --unshare-user --uid 0 --gid 0 --dev-bind / / --bind "$W/sys/gdm" /usr/share/gdm --bind "$W/sys/extensions" /usr/share/gnome-shell/extensions --bind "$W/sys/fonts" /usr/local/share/fonts \
  --ro-bind "$W/runuser" /usr/sbin/runuser --bind "$W/generate-config" /usr/share/gdm/generate-config \
  --setenv D "$D" --setenv W "$W" --setenv ME "$(id -un)" bash "$W/inside.sh" 2>&1 | tee "$W/result"
real > "$W/real-after"; if cmp "$W/real-before" "$W/real-after"; then echo "PASS the real system was not touched"; else echo "FAIL the real system changed" | tee -a "$W/result"; fi
! grep -q FAIL "$W/result" && grep -q "PASS takes itself back" "$W/result"
