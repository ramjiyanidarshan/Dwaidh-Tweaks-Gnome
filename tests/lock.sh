#!/usr/bin/env bash
# Tests the lock and login screens in hidden desktops with a made-up login service. Usage: lock.sh WORKDIR [lock+login|broken+people|crowd]
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; mkdir -p "$1"; R="$(cd "$1" && pwd)"
[ -z "$(ls -A "$R")" ] || { echo "$R is not empty."; exit 1; }
photo="${PHOTO:-$(find /usr/share/backgrounds -name '*.jpg' -o -name '*.png' | sort | grep -vi dark | head -1)}"
run() { # name, mode, people
  T="$R/$1"; X="$T/data/gnome-shell/extensions"; mkdir -p "$T"/cfg/{glib-2.0/settings,gtk-4.0,desktop-redesign} "$X"
  id=maclock@local; [ "$2" != gdm ] || id=macgreeter@local
  cp -r "$D/lock" "$X/$id"; cp "$photo" "$T/photo"
  [ "$2" != gdm ] || { cp "$photo" "$X/$id/wallpaper.jpg"; sed -i 's/maclock@local/macgreeter@local/; s/"unlock-dialog"/"gdm"/' "$X/$id/metadata.json"; }
  printf "%s\n" "[org/gnome/shell]" "enabled-extensions=['$id', 'shot@test']" "welcome-dialog-last-shown-version='99'" \
    "[org/gnome/desktop/interface]" "color-scheme='prefer-dark'" "gtk-theme='Yaru-dark'" "clock-format='12h'" "font-name='Poppins 11'" "enable-animations=${ANIMATE:-true}" \
    "[org/gnome/desktop/background]" "picture-uri='file://$T/photo'" "picture-uri-dark='file://$T/photo'" > "$T/cfg/glib-2.0/settings/keyfile"
  MODE="$2" FONTS="$HOME/.local/share/fonts" BEFORE="python3 '$D/tests/fake_login.py' '$T' '$3' $2" bash "$D/tests/run.sh" "$T" "$D/tests/${SCENE:-lock.js}" "sleep 55" > "$T/result" 2>&1 || true
}
only="${2:-lock+login broken+people crowd}"
for pair in $only; do case $pair in
  lock+login) run lock ubuntu 'Sam Lee' & run login gdm 'Sam Lee' & wait;;
  crowd) SCENE=crowd.js run crowd gdm "Alexandria Montgomery-Fitzgerald$(printf ',Person %s' $(seq 17))";;
  broken+people) BREAK=1 run broken ubuntu 'Sam Lee' & BREAK=1 PEOPLE=two run people gdm 'Sam Lee,Kim Roy' & wait;;
esac; done
bad=0
for t in ${only//+/ }; do
  echo "== $t: $(grep -c ^PASS "$R/$t/result") passed"; grep -E '^(FAIL|failed|gave up)' "$R/$t/result" && bad=1
  grep -q '^done' "$R/$t/result" || { echo "did not finish"; bad=1; }
  sed '/SHOT done/q' "$R/$t/log" | grep -E 'JS ERROR|maclock.*rror|already disposed' | grep -vE 'on purpose|DING' | sort | uniq -c && bad=1
done
exit $bad
