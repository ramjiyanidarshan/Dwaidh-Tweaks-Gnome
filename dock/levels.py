#!/usr/bin/env python3
"""Prints how loud each part of the sound now playing is, 20 times a second.

It listens to the computer's own output, never the microphone, and keeps nothing.
"""
import math
import re
import signal
import sys

import gi
gi.require_version("Gst", "1.0")
from gi.repository import GLib, Gst

BARS, BANDS, RATE, FLOOR = 20, 256, 32000, -75
signal.signal(signal.SIGPIPE, signal.SIG_DFL)  # stop when the desktop stops reading
signal.signal(signal.SIGTERM, signal.SIG_DFL)
Gst.init(None)
source = "audiotestsrc is-live=true wave=pink-noise" if "--test" in sys.argv else \
    'pulsesrc device=@DEFAULT_MONITOR@ client-name="Desktop equalizer" stream-properties="props,node.link-group=desktop-eq"'
pipe = Gst.parse_launch(f"{source} ! audioconvert ! audioresample ! audio/x-raw,rate={RATE},channels=1 "
                        f"! spectrum bands={BANDS} interval=50000000 threshold={FLOOR} ! fakesink sync=false")
loop = GLib.MainLoop()
# Bar edges are spread evenly by pitch, from 50 Hz to 14 kHz.
edges = [50 * (14000 / 50) ** (i / BARS) / (RATE / 2) * BANDS for i in range(BARS + 1)]


def on_message(_, msg):
    if msg.type == Gst.MessageType.ELEMENT and msg.get_structure().get_name() == "spectrum":
        text = msg.get_structure().to_string().split("magnitude=", 1)[1]
        text = re.split(r"[}>]", text, maxsplit=1)[0]
        values = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?(?:e[-+]?\d+)?", text)[:BANDS]]
        if len(values) < BANDS:
            return
        out = []
        for i in range(BARS):
            low = min(int(edges[i]), len(values) - 1)
            peak = max(values[low:max(low + 1, math.ceil(edges[i + 1]))])
            if peak > FLOOR:
                peak += i * 0.9  # high notes are naturally quieter
            out.append(max(0, min(100, round((peak - FLOOR) / (-15 - FLOOR) * 100))))
        print(*out, flush=True)
    elif msg.type in (Gst.MessageType.ERROR, Gst.MessageType.EOS):
        loop.quit()


bus = pipe.get_bus()
bus.add_signal_watch()
bus.connect("message", on_message)
pipe.set_state(Gst.State.PLAYING)
loop.run()
pipe.set_state(Gst.State.NULL)
