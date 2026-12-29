"""Tests the updater against a pretend GitHub on this computer. Nothing outside a temporary folder is touched."""
import functools
import hashlib
import http.server
import io
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
REPO = "ramjiyanidarshan/Dwaidh-Tweaks-Gnome"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        self.server.count += 1


class UpdateTest(unittest.TestCase):
    def setUp(self):
        self.temp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.temp)
        self.web, self.program = self.temp / "web", self.temp / "share/dwaidh-tweaks"
        self.config = self.temp / "config"
        self.web.mkdir()
        self.write(self.program, "1.9.0", "echo old >> \"$(dirname \"$0\")/../../log\"")
        (self.program / "app").mkdir()
        shutil.copy(HERE / "app/update.py", self.program / "app")
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=self.web))
        self.server.count = 0
        self.api = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, args=(0.05,), daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    @staticmethod
    def write(folder, version, script):
        folder.mkdir(parents=True)
        (folder / "VERSION").write_text(version + "\n")
        (folder / "install.sh").write_text(f"#!/bin/sh\n{script}\n")
        (folder / "install.sh").chmod(0o755)

    def publish(self, version, script="echo \"new $1\" >> \"$(dirname \"$0\")/../../log\"", inside=None, damage=False, extra=None):
        name = f"dwaidh-tweaks-{version}"
        self.write(self.temp / "build" / name, inside or version, script)
        with tarfile.open(self.web / f"{name}.tar.gz", "w:gz") as tar:
            tar.add(self.temp / "build" / name, name)
            if extra:
                info = tarfile.TarInfo(extra)
                info.size = 3
                tar.addfile(info, io.BytesIO(b"bad"))
        digest = hashlib.sha256((self.web / f"{name}.tar.gz").read_bytes()).hexdigest()
        (self.web / "SHA256SUMS").write_text(f"{'0' * 64 if damage else digest}  {name}.tar.gz\n")
        page = self.web / f"repos/{REPO}/releases"
        page.mkdir(parents=True)
        (page / "latest").write_text(json.dumps({"tag_name": f"v{version}", "assets": [
            {"name": n, "browser_download_url": f"{self.api}/{n}"} for n in (f"{name}.tar.gz", "SHA256SUMS")]}))

    def run_update(self, command):
        env = {"PATH": "/nowhere:/usr/bin:/bin", "HOME": str(self.temp), "XDG_CONFIG_HOME": str(self.config), "DWAIDH_TWEAKS_API": self.api,
               "DBUS_SESSION_BUS_ADDRESS": "unix:path=/nowhere"}
        return subprocess.run([sys.executable, "-B", str(self.program / "app/update.py"), command], env=env, capture_output=True, text=True, timeout=30)

    def version(self):
        return (self.program / "VERSION").read_text().strip()

    def log(self):
        path = self.temp / "log"
        return path.read_text().split("\n")[:-1] if path.exists() else []

    def unchanged(self, result, words):
        self.assertEqual(result.returncode, 1)
        self.assertIn(words, result.stderr)
        self.assertEqual(self.version(), "1.9.0")
        self.assertEqual([p.name for p in self.program.parent.iterdir() if p.name.startswith(".dwaidh-tweaks-")], [])

    def test_installs_a_newer_version(self):
        self.publish("1.10.0")
        self.assertIn("1.10.0 is available", self.run_update("check").stdout)
        self.assertEqual(self.version(), "1.9.0")
        result = self.run_update("auto")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.version(), "1.10.0")
        self.assertEqual(self.log(), ["new --update"])

    def test_ignores_the_same_and_older_versions(self):
        for version in ("1.9.0", "1.8.12"):
            with self.subTest(version):
                shutil.rmtree(self.web)
                self.web.mkdir()
                self.publish(version)
                self.assertIn("is the newest", self.run_update("install").stdout)
                self.assertEqual(self.version(), "1.9.0")

    def test_refuses_a_damaged_download(self):
        self.publish("2.0.0", damage=True)
        self.unchanged(self.run_update("install"), "damaged")

    def test_refuses_files_outside_its_folder(self):
        self.publish("2.0.0", extra="../../../escaped")
        self.unchanged(self.run_update("install"), "could not be unpacked")
        self.assertEqual(list(self.temp.rglob("escaped")), [])

    def test_refuses_a_release_with_the_wrong_version_inside(self):
        self.publish("2.0.0", inside="1.0.0")
        self.unchanged(self.run_update("install"), "does not contain")

    def test_puts_the_old_version_back_when_the_installer_fails(self):
        self.publish("2.0.0", script="echo broken >&2; exit 3")
        self.unchanged(self.run_update("install"), "old one was kept")
        self.assertEqual(self.log(), ["old"])
        self.assertTrue((self.program / "app/update.py").exists())

    def test_does_not_connect_when_turned_off(self):
        self.publish("2.0.0")
        (self.config / "desktop-redesign").mkdir(parents=True)
        (self.config / "desktop-redesign/settings.json").write_text('{"autoUpdate": false}')
        self.assertIn("turned off", self.run_update("auto").stdout)
        self.assertEqual(self.server.count, 0)
        self.assertEqual(self.run_update("install").returncode, 0)  # asking for it still works
        self.assertEqual(self.version(), "2.0.0")

    def test_leaves_a_git_folder_alone(self):
        self.publish("2.0.0")
        (self.program / ".git").mkdir()
        self.unchanged(self.run_update("install"), "git pull")

    def test_explains_a_missing_release_and_no_connection(self):
        self.unchanged(self.run_update("install"), "No release")
        self.api = "http://127.0.0.1:9"
        self.unchanged(self.run_update("install"), "could not be reached")


if __name__ == "__main__":
    unittest.main()
