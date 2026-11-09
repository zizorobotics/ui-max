"""Measures arena-5966399 (the speck ring) on the gif's own frames.

Extracts the 17 frames into ref/ (durations printed), lists the colours, tests whether the specks hold still between
frames (the share of ink pixels that stay ink in the next frame, against what fresh noise at the same density would
give), finds the ring's centre (the ink's centroid on the time mean), and measures the ink density by radius (the radial
profile of the time mean) and by angle per frame (the angular profile on the ring), into profile.json.

  python sketches/dither-1bit/5966399-speck-ring/measure.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageSequence

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
GIF = ROOT / "collection" / "arena" / "1-bit-animations" / "5966399-1854222ed9f0a9e872b2f8d1da655184-gif" / "original.gif"
REF = HERE / "ref"
REF.mkdir(exist_ok=True)
frames, durs = [], []
for k, f in enumerate(ImageSequence.Iterator(Image.open(GIF))):
    rgb = f.convert("RGB")
    durs.append(f.info.get("duration"))
    rgb.save(REF / ("f%02d.png" % k))
    frames.append(np.asarray(rgb.convert("L"), dtype=np.float64) / 255.0)
A = np.stack(frames)
T, H, W = A.shape
print("frames", T, "size", W, H, "durations", durs)
q = (A * 255 + 0.5).astype(np.uint8)
vals, counts = np.unique(q, return_counts=True)
order = np.argsort(-counts)
print("grey levels (value, share):", " ".join("%d:%.4f" % (vals[i], counts[i] / counts.sum()) for i in order[:10]))
ink = A < 0.5
dens = ink.mean(axis=(1, 2))
print("ink share per frame:", " ".join("%.3f" % v for v in dens))
# do the specks hold still? P(ink at t+1 | ink at t) against the density there
stay = [(ink[k] & ink[(k + 1) % T]).sum() / max(1, ink[k].sum()) for k in range(T)]
print("ink that stays ink next frame:", " ".join("%.3f" % v for v in stay))
m = ink.mean(0)
yy, xx = np.mgrid[0:H, 0:W]
cxm, cym = (m * xx).sum() / m.sum(), (m * yy).sum() / m.sum()
print("time-mean ink centroid: %.1f, %.1f" % (cxm, cym))
# ring centre: the point minimising the spread of the ink's radius on the time mean (a small grid search)
best = None
for cy in np.arange(cym - 60, cym + 61, 4):
    for cx in np.arange(cxm - 60, cxm + 61, 4):
        r = np.hypot(xx - cx, yy - cy)
        w = m
        mu = (w * r).sum() / w.sum()
        sd = np.sqrt((w * (r - mu) ** 2).sum() / w.sum())
        if best is None or sd < best[0]:
            best = (sd, cx, cy, mu)
sd, cx, cy, mu = best
print("ring centre %.1f, %.1f; mean radius %.1f, spread %.1f" % (cx, cy, mu, sd))
r = np.hypot(xx - cx, yy - cy)
bins = np.arange(0, 380, 8)
prof = [float(m[(r >= b) & (r < b + 8)].mean()) if ((r >= b) & (r < b + 8)).any() else 0.0 for b in bins]
print("radial density of the time mean (8 px bins):")
print("  " + " ".join("%d:%.2f" % (b, p) for b, p in zip(bins, prof)))
ang = np.degrees(np.arctan2(yy - cy, xx - cx)) % 360
ring = (r > mu - 1.5 * sd) & (r < mu + 1.5 * sd)
abins = np.arange(0, 360, 15)
aprof = []
for k in range(T):
    row = [float(ink[k][ring & (ang >= a) & (ang < a + 15)].mean()) for a in abins]
    aprof.append(row)
    lo = int(np.argmin(row))
    print("  f%02d  min at %3d deg (%.2f), max %.2f | %s" % (k, abins[lo] + 7, row[lo], max(row), " ".join("%.2f" % v for v in row)))
json.dump({"centre": [cx, cy], "radius": mu, "spread": sd, "radial_bins": bins.tolist(), "radial": prof,
           "angle_bins": abins.tolist(), "angular": aprof, "durations": durs, "density": dens.tolist()},
          open(HERE / "profile.json", "w"), indent=1)
print("-> ref/, profile.json")
