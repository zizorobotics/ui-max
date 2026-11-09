"""arena-50121193 (noir-line-2): the plate measured on the CPU, no GPU.

  python sketches/score-diagram/50121193-bell-curves/measure.py

Fits the five curves as bells on the baseline (each its own height A, width sigma, centre c; least squares on the centres
of the line's column cuts, each cut assigned to the curve it is unambiguously nearest), checks the equal-area reading
(A * sigma the same for all five) and a free exponent p (2 = a Gaussian), measures the axis, the baseline, the pen and the
line ends, and groups the caption's ink boxes (tools/boxes.py) into words and descender fragments. Writes measure.json.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import boxes as bx  # noqa: E402

INK = 0.863                      # the plate's line grey #dcdcdc as stored (sRGB), laid with srgb coverage
# an argument measures that image instead (a render, to check its pens) and leaves measure.json alone
SRC = sys.argv[1] if len(sys.argv) > 1 else "arena-50121193"
rgb, g = bx.load(SRC)
cov = np.clip(g / INK, 0, 1)
H, W = cov.shape
AX = 600                         # the axis column (line h at 710: 599.08 L, 600.92 D)


def centroid(p, start):
    s = p.sum()
    return (start + np.arange(len(p)) + 0.5) @ p / s if s > 0 else np.nan, s


# ---- the baseline: centre from columns near the axis (the curves are high there), ends from the column mass
rows = slice(708, 736)
cols = [x for x in range(572, 594)] + [x for x in range(607, 629)]
bl = [centroid(cov[rows, x], 708) for x in cols]
B = float(np.mean([c for c, _ in bl]))
w_base = float(np.mean([s for _, s in bl]))
mass = cov[708:736, :].sum(axis=0)
full = np.median(mass[560:590])
left = next(x for x in range(250, 600) if mass[x] > 0.5 * full)
right = next(x for x in range(950, 600, -1) if mass[x] > 0.5 * full)
# sub-pixel: the column where the mass passes half, interpolated
bx0 = left - 0.5 + (0.5 * full - mass[left - 1]) / (mass[left] - mass[left - 1])
bx1 = right + 0.5 + (mass[right] - 0.5 * full) / (mass[right] - mass[right + 1])

# ---- the axis: centre and pen from rows away from the peaks; its top from the column profile
peaks0 = [322, 439, 525, 580, 651]
arow = [y for y in range(340, 700) if min(abs(y - p) for p in peaks0) > 12]
ax = [centroid(cov[y, AX - 8:AX + 9], AX - 8) for y in arow]
AXX = float(np.mean([c for c, _ in ax]))
w_axis = float(np.mean([s for _, s in ax]))
topc = bx.crossings(g[255:300, AX], 255, INK / 2)
ATOP = topc[0][0] if topc else None

# ---- the curves: column cuts above the baseline
runs = []
for x in range(int(bx0) + 1, int(bx1)):
    if abs(x + 0.5 - AXX) < 1.5:      # the axis covers columns 599 and 600 only (599.0 to 601.0)
        continue
    y0, y1 = 270, int(B - 3.5)
    p = cov[y0:y1, x]
    on = p > 0.12
    k = 0
    while k < len(p):
        if on[k]:
            j = k
            while j < len(p) and on[j]:
                j += 1
            seg = p[max(k - 1, 0):j + 1]
            c, s = centroid(seg, y0 + max(k - 1, 0))
            runs.append((x + 0.5, c, s))
            k = j
        else:
            k += 1
runs = np.array(runs)


def gexp(u, p):
    """the bell's exponent: u^2 at the top (round, like a Gaussian), (2/p)|u|^p on the flanks; smooth for every p"""
    return (2.0 / p) * ((1 + u * u) ** (p / 2) - 1)


def bell(par, x, p=2.0):
    A, s, c = par[:3]
    return B - A * np.exp(-0.5 * gexp((x - c) / s, p))


def slope(par, x, p=2.0):
    A, s, c = par[:3]
    u = (x - c) / s
    dg = 2 * u * (1 + u * u) ** (p / 2 - 1)
    return A * np.exp(-0.5 * gexp(u, p)) * (-0.5 * dg / s)


# first guesses: peaks off the picture, widths from the crossings of row 710 (11.8 px above the baseline)
init = []
for peak, half in zip(peaks0, [100.3, 131.0, 164.3, 222.3, None]):
    A = B - peak
    s = half / np.sqrt(2 * np.log(A / (B - 710))) if half else 194.0
    init.append(np.array([A, s, AXX]))

# the assignment follows the free-exponent bell (A, sigma, c, p): a plain Gaussian sits 3 px off the spike's flanks and
# would drop them
pars = [np.r_[q, 2.0] for q in init]
assigned = None
for tol in (8.0, 6.0, 4.0, 3.0, 3.0):
    pred = np.stack([bell(q, runs[:, 0], q[3]) for q in pars])
    sl = np.stack([slope(q, runs[:, 0], q[3]) for q in pars])
    d = np.abs(runs[:, 1][None] - pred) / np.sqrt(1 + sl ** 2)
    order = np.argsort(d, axis=0)
    best, second = order[0], order[1]
    db = np.take_along_axis(d, best[None], 0)[0]
    ds = np.take_along_axis(d, second[None], 0)[0]
    expect = w_axis * np.sqrt(1 + np.take_along_axis(sl, best[None], 0)[0] ** 2)
    ok = (db < tol) & (ds > tol + 4) & (runs[:, 2] < 1.6 * expect + 0.5)
    assigned = best.copy()
    assigned[~ok] = -1
    for k in range(5):
        pts = runs[assigned == k]
        if len(pts) < 10:
            continue
        res = lambda q: (pts[:, 1] - bell(q, pts[:, 0], q[3])) / np.sqrt(1 + slope(q, pts[:, 0], q[3]) ** 2)
        pars[k] = least_squares(res, pars[k], bounds=([1, 1, 500, 1.2], [600, 600, 700, 3.0])).x

curves = []
for k in range(5):
    pts = runs[assigned == k]
    res = lambda q: (pts[:, 1] - bell(q, pts[:, 0])) / np.sqrt(1 + slope(q, pts[:, 0]) ** 2)
    q2 = least_squares(res, pars[k][:3]).x                 # the plain Gaussian on the same points, for the record
    rms = float(np.sqrt(np.mean(res(q2) ** 2)))
    resp = lambda q: (pts[:, 1] - bell(q, pts[:, 0], q[3])) / np.sqrt(1 + slope(q, pts[:, 0], q[3]) ** 2)
    qp = pars[k]
    rmsp = float(np.sqrt(np.mean(resp(qp) ** 2)))
    A, s, c = (float(v) for v in q2)
    curves.append({"A": round(A, 3), "sigma": round(s, 3), "c": round(c, 3), "area": round(A * s * np.sqrt(2 * np.pi), 1),
                   "n": int(len(pts)), "rms": round(rms, 3), "free_p": round(float(qp[3]), 3), "rms_free_p": round(rmsp, 3),
                   "x_span": [round(float(pts[:, 0].min()), 1), round(float(pts[:, 0].max()), 1)]})

# ---- the drawn paths: the free-exponent bell plus its measured residual (both sides pooled about the axis, 6 px bins,
# smoothed, applied along the normal), sampled every ~0.8 px of arc from the baseline's left end to its right end
paths, pens = [], []
for k in range(5):
    pts = runs[assigned == k]
    q = pars[k]
    resp = lambda v: (pts[:, 1] - bell(v, pts[:, 0], v[3])) / np.sqrt(1 + slope(v, pts[:, 0], v[3]) ** 2)
    r = resp(q)
    u = np.abs(pts[:, 0] - q[2])
    edges = np.arange(0, 310, 4.0)
    mid, med = [], []
    for a in edges:
        sel = (u >= a) & (u < a + 4)
        if sel.sum() >= 3:
            mid.append(a + 2)
            med.append(float(np.median(r[sel])))
    mid, med = np.array(mid), np.array(med)
    if len(med) >= 3:
        med = np.convolve(np.r_[med[0], med, med[-1]], np.ones(3) / 3, "valid")
    # past the last bin the correction holds its last value (the model's tails run high where the curves sink into the
    # baseline), and the path never goes below the baseline's centre (applied after sampling)
    corr = lambda uu: np.interp(uu, mid, med, left=med[0], right=med[-1]) if len(mid) else 0 * uu
    if "--debug" in sys.argv and k == 0:
        print("curve 0 bins (u, residual px, n):", [(float(a), round(float(b), 2), int(((u >= a - 2) & (u < a + 2)).sum())) for a, b in zip(mid, med)][:14])
        sel = np.abs(runs[:, 0] - 570.5) < 0.1
        for (a, b, c), lab in zip(runs[sel], assigned[sel]):
            print("x 570.5 run: y", round(float(b), 1), "mass", round(float(c), 1), "label", int(lab),
                  "model ys", [round(float(bell(q_, np.array([a]))[0]), 1) for q_ in pars])
    r2 = r - corr(u)
    sl = slope(q, pts[:, 0], q[3])
    pens.append(float(np.median(pts[:, 2] / np.sqrt(1 + sl ** 2))))
    xs = [float(bx0)]
    while xs[-1] < float(bx1):
        s = abs(float(slope(q, np.array([xs[-1]]), q[3])[0]))
        xs.append(min(xs[-1] + max(0.8 / np.sqrt(1 + s * s), 0.02), float(bx1)))
    xs = np.array(xs)
    f, s = bell(q, xs, q[3]), slope(q, xs, q[3])
    rn = corr(np.abs(xs - q[2]))
    nrm = np.sqrt(1 + s ** 2)
    P = np.stack([xs - rn * s / nrm, np.minimum(f + rn / nrm, B)], 1)
    paths.append([[round(float(a), 3), round(float(b), 3)] for a, b in P])
    curves[k].update({"p": round(float(q[3]), 4), "A_p": round(float(q[0]), 3), "sigma_p": round(float(q[1]), 3),
                      "c_p": round(float(q[2]), 3), "rms_traced": round(float(np.sqrt(np.mean(r2 ** 2))), 3),
                      "pen": round(pens[-1], 3), "points": len(P)})

# the widest curve's ends (column mass in a band round it)
f5 = pars[4]
m5 = np.array([cov[int(bell(f5, x + 0.5)) - 6:int(bell(f5, x + 0.5)) + 7, x].sum() for x in range(280, 320)])
full5 = np.median(m5[25:])
k5 = next(i for i in range(len(m5)) if m5[i] > 0.5 * full5)
c5x0 = 280 + k5 - 1 + 0.5 + (0.5 * full5 - m5[k5 - 1]) / (m5[k5] - m5[k5 - 1])

# (the caption is measured by recipes/score-diagram/bell-plate/caption.py into caption.json)

meas = {
    "ref": "arena-50121193", "by": "noir-line-2", "ink": "#dcdcdc",
    "baseline": {"y": round(B, 3), "x0": round(float(bx0), 2), "x1": round(float(bx1), 2), "pen": round(w_base, 3)},
    "axis": {"x": round(AXX, 3), "top": ATOP, "pen": round(w_axis, 3)},
    "curves": curves, "widest_left_end": round(float(c5x0), 2), "paths": paths,
}
if SRC == "arena-50121193":
    (HERE / "measure.json").write_text(json.dumps(meas, indent=1), encoding="utf-8")
print("baseline", meas["baseline"], " axis", meas["axis"], " widest curve's left end", meas["widest_left_end"])
for k, c in enumerate(curves):
    print(k, c)
print("A*sigma:", [round(c["A"] * c["sigma"]) for c in curves])
print("axis top rows (cols 597..603):")
print(np.round(cov[272:279, 597:604], 2))
print("baseline left end (rows 718..725, cols 294..301):")
print(np.round(cov[718:726, 294:302], 2))
