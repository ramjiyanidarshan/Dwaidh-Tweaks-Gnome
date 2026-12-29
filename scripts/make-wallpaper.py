"""Near-black wallpaper with a thin blue horizon, 1920x1080, dithered against banding."""
import math, random, os, sys
from PIL import Image
W, H = 1920, 1080
random.seed(7)
cx, cy, R = W * 0.62, H * 3.05, H * 2.35
buf = bytearray()
for y in range(H):
    for x in range(W):
        d = math.hypot(x - cx, y - cy) - R
        side = math.exp(-((x - cx) / 720) ** 2)
        if d >= 0:
            g = side * (0.34 * math.exp(-d / 150) + 0.55 * math.exp(-d / 9))
            base = (11, 13, 16)
        else:
            g = side * 0.75 * math.exp(d / 2.2)
            base = (7, 8, 10)
        n = random.random()
        for b, c in zip(base, (92, 142, 245)):
            buf.append(min(255, int(b + (c - b) * g + n)))
Image.frombytes("RGB", (W, H), bytes(buf)).save(sys.argv[1], optimize=True)
