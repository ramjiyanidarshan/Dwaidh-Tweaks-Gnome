#!/usr/bin/env python3
"""Changes how music sounds, using PipeWire's own filters.

eq.py apply G1 G2 G3 G4 G5   gains in dB for the five bands, starting the filter if needed
eq.py off                    removes the filter; sound goes straight to the speakers again

The filter runs as a separate temporary service (desktop-eq). It sits between
apps and the current output, so the chosen output and its volume stay the same.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

UNIT, NODE, LIMIT = os.environ.get("DESKTOP_EQ_UNIT", "desktop-eq"), "desktop-eq", 12.0
BANDS = [("bq_lowshelf", 90, 0.7), ("bq_peaking", 250, 0.9), ("bq_peaking", 1000, 0.9),
         ("bq_peaking", 4000, 0.9), ("bq_highshelf", 9000, 0.7)]
RUNTIME = Path(os.environ.get("PIPEWIRE_RUNTIME_DIR") or os.environ["XDG_RUNTIME_DIR"])


def run(*cmd):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=5)


def headroom(gains):
    # Turn everything down by the largest boost, so loud music does not distort.
    return 10 ** (-max(0, *gains) / 20)


def config(gains):
    nodes = [f'{{ type = builtin name = pre label = linear control = {{ "Mult" = {headroom(gains):.4f} "Add" = 0.0 }} }}']
    for i, ((label, freq, q), gain) in enumerate(zip(BANDS, gains)):
        nodes.append(f'{{ type = builtin name = b{i} label = {label} '
                     f'control = {{ "Freq" = {freq:.1f} "Q" = {q} "Gain" = {gain:.2f} }} }}')
    chain = ["pre", *(f"b{i}" for i in range(len(BANDS)))]
    links = [f'{{ output = "{a}:Out" input = "{b}:In" }}' for a, b in zip(chain, chain[1:])]
    return f"""context.properties = {{ log.level = 1 }}
context.spa-libs = {{ audio.convert.* = audioconvert/libspa-audioconvert support.* = support/libspa-support }}
context.modules = [
  {{ name = libpipewire-module-rt args = {{ nice.level = -11 }} flags = [ ifexists nofail ] }}
  {{ name = libpipewire-module-protocol-native }}
  {{ name = libpipewire-module-client-node }}
  {{ name = libpipewire-module-adapter }}
  {{ name = libpipewire-module-filter-chain
    args = {{
      node.description = "Equalizer"
      media.name = "Equalizer"
      filter.graph = {{
        nodes = [ {" ".join(nodes)} ]
        links = [ {" ".join(links)} ]
      }}
      audio.channels = 2
      audio.position = [ FL FR ]
      capture.props = {{ node.name = "{NODE}" media.class = Audio/Sink filter.smart = true filter.smart.name = "{NODE}" node.link-group = "{NODE}" }}
      playback.props = {{ node.name = "{NODE}-output" node.passive = true node.link-group = "{NODE}" }}
    }}
  }}
]
"""


def node_id():
    try:
        for item in json.loads(run("pw-dump").stdout):
            if item.get("info", {}).get("props", {}).get("node.name") == NODE:
                return item["id"]
    except ValueError:
        pass
    return None


def apply(gains):
    if run("systemctl", "--user", "is-active", UNIT).returncode == 0 and (node := node_id()) is not None:
        params = [f'"pre:Mult" {headroom(gains):.4f}', *(f'"b{i}:Gain" {g:.2f}' for i, g in enumerate(gains))]
        out = run("pw-cli", "set-param", str(node), "Props", "{ params = [ " + " ".join(params) + " ] }")
        return out.returncode
    path = RUNTIME / f"{UNIT}.conf"
    path.write_text(config(gains))
    off()
    env = [f"--setenv={k}={os.environ[k]}" for k in ("PIPEWIRE_RUNTIME_DIR",) if k in os.environ]
    out = run("systemd-run", "--user", "--quiet", "--collect", f"--unit={UNIT}",
              "--description=Desktop equalizer", *env, "pipewire", "-c", str(path))
    sys.stderr.write(out.stderr)
    return out.returncode


def off():
    run("systemctl", "--user", "stop", UNIT)
    run("systemctl", "--user", "reset-failed", UNIT)


if len(sys.argv) == 7 and sys.argv[1] == "apply":
    sys.exit(apply([max(-LIMIT, min(LIMIT, float(v))) for v in sys.argv[2:]]))
elif sys.argv[1:] == ["off"]:
    off()
else:
    sys.exit(__doc__)
