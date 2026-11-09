"""Measures arena-250298 (the swelling dots) on the gif's own frames.

Extracts the 64 frames into ref/ (durations and grey levels printed), finds the frame where the dots are smallest
(least ink), takes every dot there as a connected blob of ink (centre = its ink-weighted centroid), tests that the dots
never move (each dot centre is ink in every frame), then per frame each dot's radius from the ink inside its Voronoi
cell (valid while the discs do not reach the cell's edge), and the wave: per frame, the mean radius by distance from the
centre. Writes dots.json (centres) and wave.json (radius by distance bin per frame, and the cell-full share).

  python sketches/dither-1bit/250298-swelling-dots/measure.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageSequence
from scipy import ndimage

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
GIF = ROOT / "collection" / "arena" / "1-bit-animations" / "250298-tumblr-n48579bm7t1r2geqjo1-500-gif" / "original.gif"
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
print("frames", T, "size", W, H, "durations", sorted(set(durs)))
q = (A * 255 + 0.5).astype(np.uint8)
vals, counts = np.unique(q, return_counts=True)
o = np.argsort(-counts)
print("grey levels:", " ".join("%d:%.4f" % (vals[i], counts[i] / counts.sum()) for i in o[:8]))
two = sorted([float(vals[o[0]]) / 255, float(vals[o[1]]) / 255])
ink_v, paper = two[0], two[1]  # the darker of the two main levels is the ink (they are near equal shares)
cov = np.clip((paper - A) / (paper - ink_v), 0, 1)  # ink coverage 0..1 (anti-aliased edges as fractions)
share = cov.mean(axis=(1, 2))
print("ink share per frame:", " ".join("%.3f" % v for v in share))
k0 = int(np.argmin(share))
lab, n = ndimage.label(cov[k0] > 0.5)
cen = np.array(ndimage.center_of_mass(cov[k0], lab, range(1, n + 1)))
area = ndimage.sum(cov[k0], lab, range(1, n + 1))
print("frame %d (least ink): %d dots, area median %.1f px (radius %.2f), p10 %.1f p90 %.1f" % (
    k0, n, np.median(area), np.sqrt(np.median(area) / np.pi), np.percentile(area, 10), np.percentile(area, 90)))
# do the dots stay put? the ink at each centre in every frame
ci = np.clip(np.round(cen).astype(int), 0, [H - 1, W - 1])
at = cov[:, ci[:, 0], ci[:, 1]]
print("dot centres inked (cov > 0.5) per frame: min share %.3f" % (at > 0.5).mean(axis=1).min())
# nearest-neighbour spacing
from scipy.spatial import cKDTree
tree = cKDTree(cen)
dd, _ = tree.query(cen, k=2)
print("nearest-neighbour distance: median %.2f, p10 %.2f, p90 %.2f, min %.2f" % (np.median(dd[:, 1]), np.percentile(dd[:, 1], 10), np.percentile(dd[:, 1], 90), dd[:, 1].min()))
# Voronoi cells: every pixel to its nearest dot
yy, xx = np.mgrid[0:H, 0:W]
_, owner = tree.query(np.stack([yy.ravel(), xx.ravel()], 1))
owner = owner.reshape(H, W)
cell_area = np.bincount(owner.ravel(), minlength=n)
centre = np.array([(H - 1) / 2, (W - 1) / 2])
dist = np.hypot(cen[:, 0] - centre[0], cen[:, 1] - centre[1])
rad = np.zeros((T, n))
full = np.zeros((T, n))
for k in range(T):
    s = np.bincount(owner.ravel(), weights=cov[k].ravel(), minlength=n)
    rad[k] = np.sqrt(s / np.pi)
    full[k] = s / cell_area
bins = np.arange(0, 380, 10)
bi = np.digitize(dist, bins) - 1
wave = []
print("mean radius by distance from the centre (10 px bins), every 4th frame; '*' a bin whose cells are > 90 %% full:")
for k in range(T):
    row = []
    for b in range(len(bins) - 1):
        m = bi == b
        row.append(float(rad[k][m].mean()) if m.any() else float("nan"))
    wave.append(row)
    if k % 4 == 0:
        fl = [(full[k][bi == b] > 0.9).mean() if (bi == b).any() else 0 for b in range(len(bins) - 1)]
        print("  f%02d " % k + " ".join(("%4.1f" % v if np.isfinite(v) else "   -") + ("*" if f > 0.5 else " ") for v, f in zip(row[:36], fl[:36])))
json.dump({"centres": cen.tolist(), "area0": area.tolist(), "frame0": k0}, open(HERE / "dots.json", "w"))
json.dump({"bins": bins.tolist(), "radius": wave, "share": share.tolist(), "paper": paper, "ink": ink_v, "durations": durs}, open(HERE / "wave.json", "w"), indent=1)
print("-> ref/, dots.json, wave.json")
