"""The speck ring's density in polar cells per frame (radius bins of 8 px, angle bins of 5 degrees around the measured
centre), and whether it splits into a radial profile times an angular factor: per frame the best rank-one fit
density[r, a] ~ rad[r] * ang[a] (its residual), whether rad is the same in every frame, and how the angular factor's dip
moves (its centre by the circular mean of 1 - ang, its depth, its width at half depth). Writes polar.json: the radial
profile (all frames pooled) and the angular factor per frame (72 values each).

  python sketches/dither-1bit/5966399-speck-ring/polar.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
prof = json.load(open(HERE / "profile.json"))
cx, cy = prof["centre"]
T = 17
ink = np.stack([np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64) < 128 for k in range(T)])
H, W = ink.shape[1:]
yy, xx = np.mgrid[0:H, 0:W]
r = np.hypot(xx - cx, yy - cy)
a = np.degrees(np.arctan2(yy - cy, xx - cx)) % 360
RB = np.arange(64, 304, 8)
AB = np.arange(0, 360, 5)
ri = np.digitize(r, RB) - 1
ai = (a // 5).astype(int)
ok = (ri >= 0) & (ri < len(RB) - 1)
NR = len(RB) - 1
D = np.zeros((T, NR, 72))
cnt = np.zeros((NR, 72))
np.add.at(cnt, (ri[ok], ai[ok]), 1)
for k in range(T):
    s = np.zeros((NR, 72))
    np.add.at(s, (ri[ok], ai[ok]), ink[k][ok].astype(np.float64))
    D[k] = s / np.maximum(cnt, 1)
rads, angs = [], []
for k in range(T):
    u, sv, vt = np.linalg.svd(D[k], full_matrices=False)
    rad = u[:, 0] * sv[0]
    ang = vt[0]
    if ang.mean() < 0:
        rad, ang = -rad, -ang
    # normalise: the angular factor's top (the 90th percentile) is 1
    top = np.percentile(ang, 90)
    rad, ang = rad * top, ang / top
    fit = np.outer(rad, ang)
    res = np.sqrt(((D[k] - fit) ** 2).mean())
    rads.append(rad)
    angs.append(ang)
    dip = np.clip(1 - ang, 0, None)
    th = np.radians(AB + 2.5)
    z = (dip * np.exp(1j * th)).sum()
    centre = np.degrees(np.angle(z)) % 360
    depth = dip.max()
    half = (dip > depth / 2).sum() * 5
    print("f%02d  rank-1 residual %.3f (of a density mean %.2f)  dip at %5.1f deg, depth %.2f, half-depth width %3d deg" % (
        k, res, D[k].mean(), centre, depth, half))
rads = np.array(rads)
print("radial profile per frame (r from %d, 8 px), frames 0, 4, 8, 12:" % RB[0])
for k in (0, 4, 8, 12):
    print("  " + " ".join("%.2f" % v for v in rads[k]))
pooled = np.median(rads, axis=0)
spread = np.abs(rads - pooled).max(axis=0)
print("pooled:", " ".join("%.2f" % v for v in pooled))
print("max deviation from pooled by radius:", " ".join("%.2f" % v for v in spread))
json.dump({"centre": [cx, cy], "r0": int(RB[0]), "dr": 8, "da": 5, "radial": pooled.tolist(),
           "angular": [list(map(float, x)) for x in angs]}, open(HERE / "polar.json", "w"), indent=1)
print("-> polar.json")
