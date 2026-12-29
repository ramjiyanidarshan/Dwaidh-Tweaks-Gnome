#!/usr/bin/env python3
"""Updates Dwaidh Tweaks from its releases on GitHub.

update.py check     says whether there is a new version
update.py install   installs it
update.py auto      the daily check: installs it and shows a notification, unless turned off

A new version is unpacked and checked beside the old one, then swapped in. If its
installer fails, the old version is put back.
"""
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

REPO = "ramjiyanidarshan/Dwaidh-Tweaks-Gnome"
ROOT = Path(__file__).resolve().parent.parent
API = os.environ.get("DWAIDH_TWEAKS_API", "https://api.github.com")  # changed only by the tests
LIMIT = 50 * 1024 * 1024  # bytes
SETTINGS = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "desktop-redesign/settings.json"


class UpdateError(Exception):
    """A problem worth showing to the user, in plain words."""


def current():
    return (ROOT / "VERSION").read_text().strip()


def number(version):
    """1.10.0 is newer than 1.9.0. Anything that is not a plain version counts as nothing."""
    match = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", version.strip())
    return tuple(map(int, match.groups())) if match else ()


def fetch(url):
    if not url.startswith(("https://", API + "/")):
        raise UpdateError("The download address is not secure.")
    request = urllib.request.Request(url, headers={"User-Agent": "dwaidh-tweaks"})
    try:
        with urllib.request.urlopen(request, timeout=20) as reply:
            data = reply.read(LIMIT + 1)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise UpdateError("No release was found.") from e
        if e.code in (403, 429):
            raise UpdateError("GitHub is limiting requests. Try again in an hour.") from e
        raise UpdateError(f"GitHub answered with error {e.code}.") from e
    except OSError as e:
        raise UpdateError("GitHub could not be reached. Check your connection.") from e
    if len(data) > LIMIT:
        raise UpdateError("The download is larger than expected.")
    return data


def latest():
    """The newest release: its version and the addresses of its files."""
    try:
        data = json.loads(fetch(f"{API}/repos/{REPO}/releases/latest"))
        return {"version": data["tag_name"].removeprefix("v"),
                "files": {a["name"]: a["browser_download_url"] for a in data["assets"]}}
    except (ValueError, KeyError, TypeError) as e:
        raise UpdateError("GitHub sent an answer that could not be read.") from e


def available():
    """The newest release if it is newer than this one, otherwise None."""
    release = latest()
    return release if number(release["version"]) > number(current()) else None


def unpack(release, folder):
    """Downloads, checks and unpacks a release. Returns the folder with the new version."""
    name = f"dwaidh-tweaks-{release['version']}.tar.gz"
    files = release["files"]
    if name not in files or "SHA256SUMS" not in files:
        raise UpdateError("The release is incomplete. Try again later.")
    sums = dict(reversed(line.split(maxsplit=1)) for line in fetch(files["SHA256SUMS"]).decode().splitlines() if " " in line)
    data = fetch(files[name])
    if hashlib.sha256(data).hexdigest() != sums.get(name):
        raise UpdateError("The download is damaged. Nothing was changed.")
    archive = folder / name
    archive.write_bytes(data)
    try:
        with tarfile.open(archive) as tar:
            tar.extractall(folder, filter="data")  # refuses paths outside the folder
    except (tarfile.TarError, OSError) as e:
        raise UpdateError("The download could not be unpacked. Nothing was changed.") from e
    new = folder / name.removesuffix(".tar.gz")
    if not (new / "install.sh").is_file() or (new / "VERSION").read_text().strip() != release["version"]:
        raise UpdateError("The release does not contain what it says. Nothing was changed.")
    return new


def run_installer():
    return subprocess.run([str(ROOT / "install.sh"), "--update"], capture_output=True, text=True, timeout=120, check=False)


def install(release):
    if (ROOT / ".git").exists():
        raise UpdateError("This copy is a Git folder. Update it with: git pull && ./install.sh")
    with open(ROOT.parent / ".dwaidh-tweaks.lock", "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as e:
            raise UpdateError("Another update is already running.") from e
        # Unpacked on the same disk, so the swap is two quick renames.
        with tempfile.TemporaryDirectory(prefix=".dwaidh-tweaks-", dir=ROOT.parent) as temp:
            new, old = unpack(release, Path(temp)), Path(temp) / "old"
            ROOT.rename(old)
            try:
                new.rename(ROOT)
                result = run_installer()
                problem = result.stderr.strip()[-300:] if result.returncode else None
            except (OSError, subprocess.SubprocessError) as e:
                problem = str(e)
            if problem is not None:
                if ROOT.exists():
                    ROOT.rename(Path(temp) / "failed")
                old.rename(ROOT)
                try:
                    run_installer()  # puts the old version's files back in place
                except (OSError, subprocess.SubprocessError):
                    pass
                raise UpdateError(f"The new version could not be installed, so the old one was kept. {problem}")


def notify(title, body):
    if shutil.which("notify-send"):
        subprocess.run(["notify-send", "--app-name=Desktop Tweaks", "--icon=io.local.DesktopTweaks", title, body], check=False)


def allowed():
    try:
        return json.loads(SETTINGS.read_text()).get("autoUpdate", True) is not False
    except (OSError, ValueError, AttributeError):
        return True


def main(command):
    if command == "auto" and not allowed():
        print("Automatic updates are turned off.")
        return 0
    try:
        release = available()
        if not release:
            print(f"Version {current()} is the newest.")
            return 0
        if command == "check":
            print(f"Version {release['version']} is available. You have {current()}.")
            return 0
        install(release)
    except UpdateError as e:
        print(e, file=sys.stderr)
        return 1
    print(f"Updated to {release['version']}. Log out and back in to finish.")
    if command == "auto":
        notify(f"Dwaidh Tweaks was updated to {release['version']}", "Log out and back in to finish.")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in ("check", "install", "auto"):
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
