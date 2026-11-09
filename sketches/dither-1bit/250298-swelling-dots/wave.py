"""The wave as one radius curve: every dot has the same radius at the same phase of a wave running out from the centre.

With the dots' fixed centres (dots.json), the ink in a thin annulus at frame t is the share of its pixels within R of
some dot centre, so for equal discs R is the quantile of the pixels' nearest-dot distances at the measured ink share:
exact through any overlap. Per annulus (8 px) and frame that gives R(d, t); the wave speed v is the one that best lines
the curves up as R = F(t - d / v); F (0.25-frame bins over the 64-frame loop) is their median. Writes curve.json.

  python sketches/dither-1bit/250298-swelling-dots/wave.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
w = json.load(open(HERE / "wave.json"))
cen = np.array(json.load(open(HERE / "dots.json"))["centres"])
T = 64
paper, ink_v = w["paper"], w["ink"]
A = np.stack([np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64) / 255 for k in range(T)])
cov = np.clip((paper - A) / (paper - ink_v), 0, 1)
H, W = A.shape[1:]
yy, xx = np.mgrid[0:H, 0:W]
tree = cKDTree(cen)
nd, _ = tree.query(np.stack([yy.ravel() + 0.0, xx.ravel() + 0.0], 1))
nd = nd.reshape(H, W)
# the wave's centre: the dots' frame is centred? use the image centre, then check the best centre by the line-up below
c0 = np.array([(H - 1) / 2, (W - 1) / 2])


def radii(c):
    d = np.hypot(yy - c[0], xx - c[1])
    edges = np.arange(0, 360, 8)
    R = np.full((len(edges) - 1, T), np.nan)
    for b in range(len(edges) - 1):
        m = (d >= edges[b]) & (d < edges[b + 1])
        if m.sum() < 400:
            continue
        ndm = np.sort(nd[m])
        for k in range(T):
            s = cov[k][m].mean()
            # a disc drawn with coverage saturate(r - dist + 0.5) inks about the pixels nearer than r: R is the quantile
            R[b, k] = ndm[min(len(ndm) - 1, int(s * len(ndm)))] if s < 0.999 else np.nan
    return edges, R


def lineup(edges, R, v):
    mids = (edges[:-1] + edges[1:]) / 2
    ph = (np.arange(T)[None, :] - mids[:, None] / v) % T
    ok = np.isfinite(R)
    bins = np.floor(ph[ok] * 4).astype(int) % (T * 4)
    F = np.full(T * 4, np.nan)
    sse = 0.0
    for j in range(T * 4):
        vals = R[ok][bins == j]
        if len(vals):
            F[j] = np.median(vals)
            sse += ((vals - F[j]) ** 2).sum()
    return F, np.sqrt(sse / ok.sum())


edges, R = radii(c0)
best = None
for v in np.arange(8.0, 11.01, 0.1):
    F, rms = lineup(edges, R, v)
    if best is None or rms < best[0]:
        best = (rms, v, F)
rms, v, F = best
print("wave speed %.2f px/frame (rms %.3f px about the curve), centred" % (v, rms))
# the wave's centre: a grid of shifts (rows, columns), then the speed again at the best
bc = (rms, 0, 0)
for dy in (-10, -8, -6, -4, -2, 0, 2):
    for dx in (-8, -6, -4, -2, 0, 2):
        e2, R2 = radii(c0 + np.array([dy, dx]))
        r2 = lineup(e2, R2, v)[1]
        if r2 < bc[0]:
            bc = (r2, dy, dx)
print("best centre shift (rows %+d, columns %+d): rms %.3f" % (bc[1], bc[2], bc[0]))
c0 = c0 + np.array([bc[1], bc[2]])
edges, R = radii(c0)
# the speed from the fronts themselves: per annulus the time R crosses its mid-level going up (growth) and down
# (shrink), unwrapped along the distance, and a straight line through each
mids = (edges[:-1] + edges[1:]) / 2
mid_level = 0.5 * (np.nanmax(R) + np.nanmin(R))
fronts = {"up": [], "down": []}
for b in range(len(mids)):
    row = R[b]
    if not np.isfinite(row).sum() > 40:
        continue
    r2 = np.where(np.isfinite(row), row, np.nanmax(row))
    for k in range(T):
        a0, a1 = r2[k], r2[(k + 1) % T]
        if a0 < mid_level <= a1:
            fronts["up"].append((mids[b], k + (mid_level - a0) / (a1 - a0)))
        if a0 >= mid_level > a1:
            fronts["down"].append((mids[b], k + (a0 - mid_level) / (a0 - a1)))
vs = []
for name, pts in fronts.items():
    pts = sorted(pts)
    ds = np.array([p[0] for p in pts])
    ts = np.array([p[1] for p in pts])
    ts = np.unwrap(ts * 2 * np.pi / T) * T / (2 * np.pi)
    A_ = np.stack([ds, np.ones_like(ds)], 1)
    (slope, t0), *_ = np.linalg.lstsq(A_, ts, rcond=None)
    res = ts - (slope * ds + t0)
    vs.append(1 / slope)
    print("front %s: %d annuli, speed %.2f px/frame, t0 %.2f, rms %.2f frames" % (name, len(ds), 1 / slope, t0, np.sqrt((res ** 2).mean())))
v = float(np.mean(vs))
F, rms = lineup(edges, R, v)
print("wave speed %.2f px/frame from the fronts (rms %.3f px about the curve)" % (v, rms))
# fill gaps in F (circular) and smooth lightly
idx = np.arange(T * 4)
okF = np.isfinite(F)
Ff = np.interp(idx, np.concatenate([idx[okF] - T * 4, idx[okF], idx[okF] + T * 4]), np.concatenate([F[okF]] * 3))
Fs = (np.roll(Ff, 1) + 2 * Ff + np.roll(Ff, -1)) / 4
print("F (radius by phase, every frame):", " ".join("%.1f" % Fs[j] for j in range(0, T * 4, 4)))
print("min %.2f max %.2f" % (Fs.min(), Fs.max()))
json.dump({"speed": v, "centre": [float(c0[1]), float(c0[0])], "step": 0.25, "curve": [round(float(x), 3) for x in Fs]}, open(HERE / "curve.json", "w"), indent=1)
print("-> curve.json")
