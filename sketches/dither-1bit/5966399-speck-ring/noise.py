"""What kind of grain the specks are: in the ring's even body (density 0.25-0.75 by the polar fit), the chance that a
pixel's right or lower neighbour is ink given that it is ink, against the density itself (white noise: equal; blue
noise or error diffusion: lower; clustered: higher), and the size of ink clumps where the density is low.

  python sketches/dither-1bit/5966399-speck-ring/noise.py [ours]   (ours: the capture in renders/ instead of the gif)
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
p = json.load(open(HERE / "polar.json"))
cx, cy = p["centre"]
T = 17
names = [HERE / "renders" / ("frame_%03d.png" % k) for k in range(T)] if "ours" in sys.argv else [HERE / "ref" / ("f%02d.png" % k) for k in range(T)]
ink = np.stack([np.asarray(Image.open(n).convert("L"), dtype=np.float64) < 128 for n in names])
H, W = ink.shape[1:]
yy, xx = np.mgrid[0:H, 0:W]
r = np.hypot(xx - cx, yy - cy)
a = np.degrees(np.arctan2(yy - cy, xx - cx)) % 360
rad = np.interp(r, p["r0"] + 4 + 8 * np.arange(len(p["radial"])), p["radial"], left=0, right=0)
for lo, hi in ((0.1, 0.3), (0.3, 0.5), (0.5, 0.7), (0.7, 0.9)):
    num_r = num_d = den = dens = 0
    for k in range(T):
        ang = np.interp(a, np.arange(72) * 5 + 2.5, p["angular"][k], period=360)
        tone = np.clip(rad * ang, 0, 1)
        m = (tone > lo) & (tone < hi)
        m[:, -1] = False
        m[-1, :] = False
        i = ink[k]
        den += (i & m).sum()
        num_r += (i & np.roll(i, -1, axis=1) & m).sum()
        num_d += (i & np.roll(i, -1, axis=0) & m).sum()
        dens += i[m].sum() / max(1, m.sum())
    print("tone %.1f-%.1f: ink share %.3f; P(right ink | ink) %.3f, P(below ink | ink) %.3f" % (lo, hi, dens / T, num_r / den, num_d / den))
