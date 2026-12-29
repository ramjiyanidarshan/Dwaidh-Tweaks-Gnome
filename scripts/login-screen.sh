#!/usr/bin/env bash
# Gives the login screen, which you see when the computer starts, the look of the lock screen.
# Usage: sudo login-screen.sh on|off     login-screen.sh status
#
# It changes no file of Ubuntu's. It adds these, which "off" removes:
#   /usr/share/gnome-shell/extensions/macgreeter@local   the design and a copy of your wallpaper
#   /usr/share/gdm/dconf/95-dwaidh-tweaks                turns it on, for the login screen only
#   /usr/local/share/fonts/dwaidh-tweaks                 your font, if it is only in your home folder
# Ubuntu still checks the password. Run "on" again after changing the wallpaper.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin; umask 022
D="$(cd "$(dirname "$0")/.." && pwd)"; ID=macgreeter@local
T="/usr/share/gnome-shell/extensions/$ID"; G=/usr/share/gdm; C="$G/dconf/95-dwaidh-tweaks"; F=/usr/local/share/fonts/dwaidh-tweaks

if [ "${1:-}" = status ]; then
  [ -e "$C" ] || { echo off; exit 0; }
  for f in extension.js lock.css arrow-symbolic.svg; do cmp -s "$D/lock/$f" "$T/$f" || { echo old; exit 0; }; done
  echo on; exit 0
fi
case "${1:-}" in on|off) ;; *) echo "Usage: sudo $0 on|off"; exit 1;; esac
[ "$(id -u)" = 0 ] || { echo "This changes the login screen for the whole computer, so run: sudo $0 $1"; exit 1; }

remove() { rm -f "${C:?}"; rm -rf "${T:?}" "${F:?}"; fc-cache -f /usr/local/share/fonts 2>/dev/null || true; }
if [ "$1" = off ]; then
  remove; "$G/generate-config"
  echo "Ubuntu's own login screen is back. You will see it the next time you log out or start the computer."; exit 0
fi

# ---- can this computer show it? ----
U="${SUDO_USER:-}"; [ -z "${PKEXEC_UID:-}" ] || U="$(id -nu "$PKEXEC_UID")"
if [ -z "$U" ] || [ "$U" = root ]; then echo "Run this with sudo from your own account, so it can use your wallpaper."; exit 1; fi
[ -d "$G/dconf" ] && [ -x "$G/generate-config" ] || { echo "Ubuntu's login screen (GDM) was not found. Nothing was changed."; exit 1; }
shell="$(gnome-shell --version | grep -oE '[0-9]+' | head -1)"
grep -q "\"shell-version\": \[\"$shell\"\]" "$D/lock/metadata.json" || { echo "This is not made for GNOME $shell. Nothing was changed."; exit 1; }

# ---- prepare everything in a private folder first ----
W="$(mktemp -d)"; trap 'rm -rf "${W:?}"' EXIT
uid="$(id -u "$U")"; home="$(getent passwd "$U" | cut -d: -f6)"
mine() { runuser -u "$U" -- env HOME="$home" XDG_RUNTIME_DIR="/run/user/$uid" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uid/bus" python3 -B "$D/scripts/login-look.py" "$@"; }
mkdir -p "$W/ext" "$W/fonts" "$W/dconf"
install -m644 "$D/lock/extension.js" "$D/lock/lock.css" "$D/lock/arrow-symbolic.svg" "$W/ext/"
sed 's/maclock@local/macgreeter@local/; s/"unlock-dialog"/"gdm"/; s/Lock Screen"/Login Screen"/' "$D/lock/metadata.json" > "$W/ext/metadata.json"
grep -q '"session-modes": \["gdm"\]' "$W/ext/metadata.json" || { echo "The design's files are damaged. Nothing was changed."; exit 1; }
mine wallpaper > "$W/ext/wallpaper.jpg" || : > "$W/ext/wallpaper.jpg"
[ -s "$W/ext/wallpaper.jpg" ] || { rm -f "$W/ext/wallpaper.jpg"; echo "Your wallpaper could not be read, so the login screen will be plain dark."; }
for n in $(seq 0 19); do
  mine font "$n" > "$W/fonts/$n.ttf" || : > "$W/fonts/$n.ttf"
  [ -s "$W/fonts/$n.ttf" ] || { rm -f "$W/fonts/$n.ttf"; break; }
done
settings="$(mine settings || true)"
{
  echo "# Made by Dwaidh Tweaks. Remove with: login-screen.sh off"
  echo "[org/gnome/shell]"; echo "enabled-extensions=['$ID']"; echo; echo "[org/gnome/desktop/interface]"
  # Only plain values are let through: a mistake in this file could keep the login screen from starting.
  grep -xE "font-name [A-Za-z0-9 .,-]{1,60}" <<<"$settings" | sed -E "s/^font-name (.*)$/font-name='\1'/" || true
  grep -xE "clock-format (12h|24h)" <<<"$settings" | sed -E "s/^clock-format (.*)$/clock-format='\1'/" || true
} > "$W/dconf.new"
cp -rL "$G/dconf/." "$W/dconf/"; install -m644 "$W/dconf.new" "$W/dconf/${C##*/}"
dconf compile "$W/compiled" "$W/dconf" || { echo "The settings did not pass the check. Nothing was changed."; exit 1; }

# ---- put it in place, and take it back if the login screen's own check fails ----
rm -rf "${T:?}" "${F:?}"
mkdir -p "$T"; install -m644 "$W"/ext/* "$T/"
if [ -n "$(ls "$W/fonts")" ]; then mkdir -p "$F"; install -m644 "$W"/fonts/* "$F/"; fi
fc-cache -f /usr/local/share/fonts 2>/dev/null || true
install -m644 "$W/dconf.new" "$C"
if ! "$G/generate-config"; then
  remove; "$G/generate-config" || true
  echo "The login screen did not accept the new settings, so they were removed again."; exit 1
fi
echo "Done. You will see the new login screen the next time you log out or start the computer."
echo "Undo with: sudo $D/scripts/login-screen.sh off"
