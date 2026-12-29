#!/usr/bin/env bash
# Turns off glass notifications and dialog boxes. Notifications change straight away; apps when reopened.
set -euo pipefail
D="$(cd "$(dirname "$0")/.." && pwd)"
python3 -B "$D/app/glass.py" off
echo "Off. Turn it on again with: $D/scripts/glass-on.sh"
