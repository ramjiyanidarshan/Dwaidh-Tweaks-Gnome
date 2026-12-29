#!/usr/bin/env bash
# Checks for a new release once a day. Use "timer.sh remove" to stop that.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"; N=dwaidh-tweaks-update; U="${HOME:?}/.config/systemd/user"
if [ "${1:-}" = remove ]; then
  systemctl --user disable --now $N.timer 2>/dev/null || true
  rm -f "${U:?}/${N:?}.service" "${U:?}/${N:?}.timer"
  systemctl --user daemon-reload 2>/dev/null || true
  exit
fi
mkdir -p "$U"
cat > "$U/$N.service" <<F
[Unit]
Description=Update Dwaidh Tweaks

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -B "$D/app/update.py" auto
F
cat > "$U/$N.timer" <<F
[Unit]
Description=Check for a new version of Dwaidh Tweaks once a day

[Timer]
OnCalendar=daily
RandomizedDelaySec=2h
Persistent=true

[Install]
WantedBy=timers.target
F
systemctl --user daemon-reload 2>/dev/null && systemctl --user enable --now $N.timer 2>/dev/null \
  || echo "Note: the daily update check could not be started. Updates still work from Desktop Tweaks."
