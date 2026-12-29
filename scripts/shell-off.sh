#!/usr/bin/env bash
# Returns the top bar, menus and app drawer to Ubuntu's own style at next login.
rm -f "$HOME/.config/systemd/user/org.gnome.Shell@ubuntu.service.d/desktop-redesign.conf"
rm -f "$HOME/.local/share/desktop-redesign/shell-dark.css"
systemctl --user daemon-reload || true
echo "Off. Log out and back in to finish."
