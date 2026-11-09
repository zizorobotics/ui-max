"""arena-28239883 (noir-line-2): the two-pins plate measured on the CPU, no GPU.

  python sketches/score-diagram/28239883-two-pins/measure.py [image]

Every circle is fitted to radial cuts (a cut whose ink is not one pen wide, a crossing or a dash's gap, is dropped): the
solid circles through the two pins (two big ones, the one on the pins' diameter, the two lens arcs), the chord between
the pins, the dashed circles round each pin (four a side, the outer one clipped at the plate's frame). Each dashed line's
pattern is read off the coverage along it: every dash's start and end in arc length, so the period, the dash and the
phase come from the plate. The pins are where the solid circles meet. The pens are integrated cuts. Writes measure.json
(unless an image is given: then it only prints, to check a render).
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import map_coordinates
from scipy.optimize import least_squares

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import boxes as bx  # noqa: E402

SRC = sys.argv[1] if len(sys.argv) > 1 else "arena-28239883"
_, g = bx.load(SRC)
INK = float(np.percentile(g[g > 0.5], 90))
cov = np.clip(g / INK, 0, 1)
AXY = 523.7                                   # the horizontal axis's row (line v at x 606: the chord at 522.52-524.92)


def S(x, y):
    return map_coordinates(cov, [np.asarray(y) - 0.5, np.asarray(x) - 0.5], order=1, mode="constant")


def radial(cx, cy, r, angles, half=5.0):
    """centroid radius and integrated ink of a cut across the circle at each angle (degrees, clockwise from +x)"""
    th = np.radians(angles)
    rs = np.arange(r - half, r + half, 0.1)
    u = np.stack([np.cos(th), np.sin(th)], 1)
    p = S(cx + u[:, 0, None] * rs[None], cy + u[:, 1, None] * rs[None])
    m = p.sum(1) * 0.1
    c = (p * rs[None]).sum(1) * 0.1 / np.maximum(m, 1e-6)
    return c, m


def fit_circle(cx, cy, r, angles, pen, fix_cy=None):
    for half in (6.0, 3.5):
        c, m = radial(cx, cy, r, angles, half)
        ok = (m > 0.7 * pen) & (m < 1.3 * pen)
        th = np.radians(angles[ok])
        P = np.stack([cx + np.cos(th) * c[ok], cy + np.sin(th) * c[ok]], 1)
        if fix_cy is None:
            q = least_squares(lambda q: np.hypot(P[:, 0] - q[0], P[:, 1] - q[1]) - q[2], [cx, cy, r]).x
            cx, cy, r = (float(v) for v in q)
        else:
            q = least_squares(lambda q: np.hypot(P[:, 0] - q[0], P[:, 1] - fix_cy) - q[1], [cx, r]).x
            cx, cy, r = float(q[0]), fix_cy, float(q[1])
    res = np.hypot(P[:, 0] - cx, P[:, 1] - cy) - r
    return cx, cy, r, float(np.sqrt(np.mean(res ** 2))), int(ok.sum()), float(np.median(m[ok]))


def runs_along(xs, ys, step):
    """ink runs along a sampled line (coverage integrated across it): [(start, end)] in arc length, 50 % ends"""
    p = np.clip(xs * 0, 0, 0)
    p = S(xs, ys)
    on = p > 0.5
    out, k = [], 0
    while k < len(p):
        if on[k]:
            j = k
            while j + 1 < len(p) and on[j + 1]:
                j += 1
            a = (k - (p[k] - 0.5) / max(p[k] - p[k - 1], 1e-6)) * step if k > 0 else 0.0
            b = (j + (p[j] - 0.5) / max(p[j] - p[j + 1], 1e-6)) * step if j + 1 < len(p) else j * step
            out.append((round(float(a), 2), round(float(b), 2)))
            k = j + 1
        else:
            k += 1
    return out


PEN0 = 2.4
# ---- the solid circles (first guesses from the crossings of column 606 and row 522)
SOLID = {"big_top": (600, 410.05, 214.55, None), "big_bottom": (600, 637.65, 214.65, None), "diameter": (600, 523.75, 181.95, None),
         "lens_top": (600, 903.6, 420.6, (244, 296)), "lens_bottom": (600, 143.8, 420.9, (64, 116))}
solid = {}
for name, (cx, cy, r, span) in SOLID.items():
    ang = np.arange(span[0], span[1], 0.1) if span else np.arange(0, 360, 0.2)
    cx, cy, r, rms, n, pen = fit_circle(cx, cy, r, ang, PEN0)
    solid[name] = {"c": [round(cx, 3), round(cy, 3)], "r": round(r, 3), "rms": round(rms, 3), "n": n, "pen": round(pen, 3)}

# the pins: where the circles meet (each pair of the big and diameter circles, averaged)
def meet(c1, c2):
    (x1, y1), r1 = c1["c"], c1["r"]
    (x2, y2), r2 = c2["c"], c2["r"]
    d = np.hypot(x2 - x1, y2 - y1)
    a = (r1 * r1 - r2 * r2 + d * d) / (2 * d)
    h = np.sqrt(max(r1 * r1 - a * a, 0))
    mx, my = x1 + a * (x2 - x1) / d, y1 + a * (y2 - y1) / d
    return [(mx + h * (y2 - y1) / d, my - h * (x2 - x1) / d), (mx - h * (y2 - y1) / d, my + h * (x2 - x1) / d)]


pts = []
for a_, b_ in (("big_top", "big_bottom"), ("big_top", "diameter"), ("big_bottom", "diameter")):
    pts += meet(solid[a_], solid[b_])
pts = np.array(pts)
PA = pts[pts[:, 0] < 600].mean(0)
PB = pts[pts[:, 0] > 600].mean(0)

# the chord between the pins: its row from cuts, its ends at the pins
chord_y = []
for x in range(450, 751, 10):
    if abs(x - 600) < 6:
        continue
    o = np.arange(-4, 4, 0.1)
    p = S(np.full(len(o), x), AXY + o)
    chord_y.append(float((p * (AXY + o)).sum() / p.sum()))
CHY = float(np.median(chord_y))

# ---- the dashed circles round each pin (guesses from row 522), each fitted with its centre on the axis row
DASHED = {"L1": (418.0, 42.0), "L2": (385.25, 91.75), "L3": (365.0, 130.0), "L4": (234.8, 312.7)}
FRAME = (185.0, 1015.0)                       # the outer arcs stop at these columns (the verdict: x ~185 and ~1015)
dashed = {}
for name, (cx, r) in DASHED.items():
    for side, cxx in (("L", cx), ("R", 1200 - cx)):
        key = name if side == "L" else "R" + name[1:]
        if name == "L4":                      # the outer arc: only the part inside the frame, away from the axis
            ang = np.r_[np.arange(-99, -12, 0.1), np.arange(12, 99, 0.1)] if side == "L" else np.r_[np.arange(81, 168, 0.1), np.arange(192, 279, 0.1)]
        else:
            ang = np.arange(0, 360, 0.1)
        fx, fy, fr, rms, n, pen = fit_circle(cxx, AXY, r, ang % 360, PEN0, fix_cy=CHY)
        dashed[key] = {"c": [round(fx, 3), round(fy, 3)], "r": round(fr, 3), "rms": round(rms, 3), "n": n, "pen": round(pen, 3)}

# the dash patterns: coverage along each dashed circle (clockwise from +x), runs in arc length
for key, d in dashed.items():
    (cx, cy), r = d["c"], d["r"]
    step_deg = 0.02
    th = np.radians(np.arange(0, 360, step_deg))
    xs, ys = cx + r * np.cos(th), cy + r * np.sin(th)
    runs = runs_along(xs, ys, r * np.radians(step_deg))
    L = 2 * np.pi * r
    lens = np.array([b - a for a, b in runs])
    starts = np.array([a for a, b in runs])
    good = (lens > 3) & (lens < 14)
    d["circumference"] = round(float(L), 2)
    d["dashes"] = int(good.sum())
    d["dash"] = round(float(np.median(lens[good])), 3)
    gaps = np.diff(starts[good])
    d["period"] = round(float(np.median(gaps[(gaps > 8) & (gaps < 30)])), 3)
    d["first_start"] = round(float(starts[good][0]), 2)      # arc length from angle 0 (the +x point) clockwise
    d["runs"] = [list(rn) for rn in runs[:6]]
    if key[1] == "4":                                         # the clipped arc: where it meets the frame
        fx = FRAME[0] if key[0] == "L" else FRAME[1]
        dy = np.sqrt(max(r * r - (fx - cx) ** 2, 0))
        d["frame_y"] = [round(cy - dy, 2), round(cy + dy, 2)]

# ---- the dashed axes: runs along the row and the column
hx = np.arange(150, 1050, 0.05)
haxis = runs_along(hx, np.full(len(hx), CHY), 0.05)
vy = np.arange(150, 900, 0.05)
vaxis = runs_along(np.full(len(vy), 600.0), vy, 0.05)
o = np.arange(-4, 4, 0.1)
pen_axis = float(np.median([S(np.full(len(o), 600.0) + o, np.full(len(o), y)).sum() * 0.1 for y in (166, 182, 198, 214, 230)]))

meas = {"ref": "arena-28239883", "by": "noir-line-2", "ink": INK, "pins": [[round(float(PA[0]), 3), round(float(PA[1]), 3)], [round(float(PB[0]), 3), round(float(PB[1]), 3)]],
        "chord_y": round(CHY, 3), "solid": solid, "dashed": dashed,
        "h_axis_runs": [[a + 150, b + 150] for a, b in haxis], "v_axis_runs": [[a + 150, b + 150] for a, b in vaxis], "pen_axis": round(pen_axis, 3)}
if SRC == "arena-28239883":
    (HERE / "measure.json").write_text(json.dumps(meas, indent=1), encoding="utf-8")
print("ink", round(INK, 4), " pins", meas["pins"], " chord y", meas["chord_y"], " axis pen", meas["pen_axis"])
for k, v in solid.items():
    print(k, v)
for k, v in dashed.items():
    print(k, {kk: vv for kk, vv in v.items() if kk != "runs"})
print("h axis runs", len(haxis), haxis[:4], haxis[-3:])
print("v axis runs", len(vaxis), vaxis[:3], vaxis[-2:])
