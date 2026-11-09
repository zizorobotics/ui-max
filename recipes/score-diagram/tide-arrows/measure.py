"""arena-25014376 (noir-line-2): the tide plate measured on the CPU, no GPU.

  python sketches/score-diagram/25014376-tide-arrows/measure.py [image]

The circle (centre and radius fitted to radial cuts, the arcs between its gaps), the starburst (ray angles from a ring of
samples, each ray's reach), the arrows (each shaft refined from a first guess read off a 10 px grid: cuts across it give
its line, the profile along it gives its ends; a tail on the circle is the line's crossing with the circle), the arrowhead
(barb length and half-angle from the horizontal arrow at the left), the pen. Writes measure.json (unless an image is given:
then it only prints, to check a render).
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

SRC = sys.argv[1] if len(sys.argv) > 1 else "arena-25014376"
_, g = bx.load(SRC)
INK = float(np.percentile(g[g > 0.5], 90)) if (g > 0.5).any() else 0.855
cov = np.clip(g / INK, 0, 1)


def S(x, y):
    """bilinear coverage at pixel coordinates (pixel centres at +0.5)"""
    return map_coordinates(cov, [np.asarray(y) - 0.5, np.asarray(x) - 0.5], order=1, mode="constant")


# ---- the circle
C0, R0 = np.array([600.0, 509.8]), 240.5
th = np.radians(np.arange(0, 360, 0.25))
rs = np.arange(R0 - 7, R0 + 7, 0.25)
U = np.stack([np.cos(th), np.sin(th)], 1)
prof = S(C0[0] + U[:, 0, None] * rs[None], C0[1] + U[:, 1, None] * rs[None])
mass = prof.sum(1) * 0.25
cen = (prof * rs[None]).sum(1) * 0.25 / np.maximum(mass, 1e-6)
pen_c = float(np.median(mass[mass > 1]))
ok = (mass > 0.7 * pen_c) & (mass < 1.3 * pen_c)
# only the four true arcs (the near-tangent arrows at 215-235 degrees and their mirrors lie in the band too)
deg = np.degrees(th)
ok &= ((deg > 153) & (deg < 207)) | ((deg > 240) & (deg < 300)) | ((deg > 333) | (deg < 27)) | ((deg > 60) & (deg < 120))
ok &= np.min(np.abs(((deg[:, None] - np.array([0, 90, 180, 270, 76.6, 103.4, 256.6, 283.4])[None]) + 180) % 360 - 180), 1) > 2.5
P = C0[None] + U[ok] * cen[ok, None]
fit = least_squares(lambda q: np.hypot(P[:, 0] - q[0], P[:, 1] - q[1]) - q[2], [C0[0], C0[1], R0]).x
CX, CY, R = (float(v) for v in fit)
efit = least_squares(lambda q: np.hypot((P[:, 0] - q[0]) / q[2], (P[:, 1] - q[1]) / q[3]) - 1, [CX, CY, R, R]).x
rms_c = float(np.sqrt(np.mean((np.hypot(P[:, 0] - CX, P[:, 1] - CY) - R) ** 2)))
# arcs: the angular mass on the fitted circle, runs above half a pen; ends interpolated
th2 = np.arange(0, 360, 0.05)
U2 = np.stack([np.cos(np.radians(th2)), np.sin(np.radians(th2))], 1)
rr = np.arange(R - 4, R + 4, 0.25)
m2 = S(CX + U2[:, 0, None] * rr[None], CY + U2[:, 1, None] * rr[None]).sum(1) * 0.25
on = m2 > 0.5 * pen_c
arcs = []
start = None
k0 = int(np.argmin(on))                     # begin inside a gap so every arc is whole
for i in range(len(th2) + 1):
    k = (k0 + i) % len(th2)
    if on[k] and start is None:
        start = th2[k]
    if not on[k] and start is not None:
        arcs.append([round(float(start), 2), round(float(th2[(k - 1) % len(th2)]), 2)])
        start = None

# ---- the starburst
SC = np.array([600.0, 509.6])
for _ in range(2):                          # its centre from the horizontal and vertical rays
    yh = [float((S(np.full(41, x), SC[1] - 5 + np.arange(41) * 0.25) * (SC[1] - 5 + np.arange(41) * 0.25)).sum() / S(np.full(41, x), SC[1] - 5 + np.arange(41) * 0.25).sum()) for x in (530, 545, 655, 670)]
    xv = [float((S(SC[0] - 5 + np.arange(41) * 0.25, np.full(41, y)) * (SC[0] - 5 + np.arange(41) * 0.25)).sum() / S(SC[0] - 5 + np.arange(41) * 0.25, np.full(41, y)).sum()) for y in (440, 455, 565, 580)]
    SC = np.array([np.mean(xv), np.mean(yh)])
ang = np.arange(0, 360, 0.1)
ring = S(SC[0] + 70 * np.cos(np.radians(ang)), SC[1] + 70 * np.sin(np.radians(ang)))
rays = []
for i in range(len(ang)):
    if ring[i] > 0.3 and ring[i] >= ring[i - 1] and ring[i] >= ring[(i + 1) % len(ang)]:
        w = np.arange(i - 25, i + 26) % len(ang)
        a = float(np.degrees(np.angle((ring[w] * np.exp(1j * np.radians(ang[w]))).sum())) % 360)
        if not rays or min(abs(a - r) for r in rays) > 3:
            rays.append(a)
ray_pens = []
for a in rays:                              # the rays' pen: cuts across each ray 50-90 px out, integrated
    u_, n_ = np.array([np.cos(np.radians(a)), np.sin(np.radians(a))]), np.array([-np.sin(np.radians(a)), np.cos(np.radians(a))])
    o = np.arange(-4, 4, 0.1)
    for r_ in (50, 65, 80, 95):
        q = SC + u_ * r_
        ray_pens.append(float(S(q[0] + n_[0] * o, q[1] + n_[1] * o).sum() * 0.1))
reach = []
for a in rays:
    t = np.arange(20, 150, 0.1)
    p = S(SC[0] + t * np.cos(np.radians(a)), SC[1] + t * np.sin(np.radians(a)))
    j = int(np.nonzero(p > 0.5)[0][-1])
    reach.append(round(float(t[j] + (p[j] - 0.5) / max(p[j] - p[j + 1], 1e-6) * 0.1), 2))

# ---- the arrows: first guesses (tail, tip) read off a 10 px grid, the right half mirrored about x 600, the lower half
# about the circle's centre row; 'on' = the tail sits on the circle
TOP = [((600, 269), (600, 342.5), True), ((545, 276), (501, 345), True), ((464, 314), (404, 367.5), False),
       ((428, 332.5), (327.5, 389), False), ((391.5, 383.5), (263.5, 420), False), ((359, 509.5), (214.2, 509.5), True)]
guesses = []
for tail, tip, onc in TOP:
    guesses.append((tail, tip, onc))
    if tail[0] != 600:
        guesses.append(((1200 - tail[0], tail[1]), (1200 - tip[0], tip[1]), onc))
for tail, tip, onc in list(guesses):
    if abs(tail[1] - 509.5) > 1:
        guesses.append(((tail[0], 2 * CY - tail[1]), (tip[0], 2 * CY - tip[1]), onc))


def refine(tail, tip, onc):
    a, b = np.array(tail, float), np.array(tip, float)
    for _ in range(2):
        L = np.linalg.norm(b - a)
        d = (b - a) / L
        n = np.array([-d[1], d[0]])
        pts, ms = [], []
        for f in np.linspace(0.2, 0.7, 14):
            q = a + d * L * f
            o = np.arange(-6, 6, 0.25)
            p = S(q[0] + n[0] * o, q[1] + n[1] * o)
            if p.sum() * 0.25 < 1:
                continue
            ms.append(p.sum() * 0.25)
            pts.append(q + n * float((p * o).sum() / p.sum()))
        pts = np.array(pts)
        m = pts.mean(0)
        _, _, vt = np.linalg.svd(pts - m)
        d2 = vt[0] if vt[0] @ d > 0 else -vt[0]
        t = np.arange(-12, L + 12, 0.05)
        line = m + d2[None] * ((a - m) @ d2 + t)[:, None]
        p = S(line[:, 0], line[:, 1])
        # the run of ink that holds the shaft's middle: its ends are the tail and the tip (a gap before the tail stops it)
        jm = int(np.argmin(np.abs(t - 0.45 * L)))
        j1 = jm
        while j1 + 1 < len(p) and p[j1 + 1] > 0.5:
            j1 += 1
        j0 = jm
        while j0 - 1 >= 0 and p[j0 - 1] > 0.5:
            j0 -= 1
        tip_t = t[j1] + (p[j1] - 0.5) / max(p[j1] - p[j1 + 1], 1e-6) * 0.05
        tail_t = t[j0] - (p[j0] - 0.5) / max(p[j0] - p[j0 - 1], 1e-6) * 0.05
        base = m + d2 * ((a - m) @ d2)
        b = base + d2 * tip_t
        a = base + d2 * tail_t
    if onc:                                 # the tail where the line meets the circle (nearest crossing)
        f0 = a - np.array([CX, CY])
        bq, cq = 2 * f0 @ d2, f0 @ f0 - R * R
        disc = bq * bq - 4 * cq
        if disc > 0:
            roots = [(-bq - np.sqrt(disc)) / 2, (-bq + np.sqrt(disc)) / 2]
            s = min(roots, key=abs)
            a = a + d2 * s
    return a, b, float(np.median(ms))


arrows, pens = [], []
for tail, tip, onc in guesses:
    a, b, mpen = refine(tail, tip, onc)
    arrows.append({"tail": [round(float(a[0]), 2), round(float(a[1]), 2)], "tip_end": [round(float(b[0]), 2), round(float(b[1]), 2)],
                   "on_circle": onc})
    pens.append(mpen)

# ---- the arrowhead on the left horizontal arrow: a filled head swept back into a notch (tip, barb, notch, barb).
# Its front edges from the 50 % crossings of columns behind the tip, its back edges from the crossings of rows between
# the barb tips and the shaft; the edges' lines give the corners, all relative to the tip on the shaft's axis.
hx = [a for a in arrows if abs(a["tail"][1] - CY) < 3 and a["tip_end"][0] < 400][0]
yS = hx["tail"][1]
x0h = hx["tip_end"][0]


def cross_first(p, t):
    j = int(np.nonzero(p > 0.5)[0][0])
    return float(t[j] - (p[j] - 0.5) / max(p[j] - p[j - 1], 1e-6) * (t[1] - t[0]))


front = {-1: [], 1: []}
for x in np.arange(x0h + 3, x0h + 15, 0.5):
    for sgn in (-1, 1):
        o = np.arange(12, 0, -0.05) * sgn           # from outside in toward the axis
        front[sgn].append((x, yS + cross_first(S(np.full(len(o), x), yS + o), o)))
back = {-1: [], 1: []}
for sgn in (-1, 1):
    for dy in np.arange(2.6, 5.6, 0.25):            # rows between the shaft's edge and the barb tip
        xs = np.arange(x0h + 30, x0h, -0.05)        # from behind the head toward the tip
        p = S(xs, np.full(len(xs), yS + sgn * dy))
        if (p > 0.5).any():
            back[sgn].append((x0h + 30 - cross_first(p, x0h + 30 - xs), yS + sgn * dy))
kf = {s: np.polyfit(np.array(front[s])[:, 0], np.array(front[s])[:, 1], 1) for s in (-1, 1)}
kb = {s: np.polyfit(np.array(back[s])[:, 1], np.array(back[s])[:, 0], 1) for s in (-1, 1)}   # x as a function of y
tipx = float((kf[1][1] - kf[-1][1]) / (kf[-1][0] - kf[1][0]))      # the front edges meet: the tip
half = float(np.degrees(np.arctan((abs(kf[-1][0]) + abs(kf[1][0])) / 2)))
barbs, notch = [], []
for s in (-1, 1):
    # the barb tip: front edge (y = a x + b) meets back edge (x = c y + d)
    a_, b_ = kf[s]
    c_, d_ = kb[s]
    yb = (a_ * d_ + b_) / (1 - a_ * c_)
    barbs.append((c_ * yb + d_ - tipx, abs(yb - yS)))
    notch.append(c_ * yS + d_ - tipx)               # the back edge reaches the axis
head = {"tip_x": round(tipx, 2), "tip_end_x": x0h, "half_angle": round(half, 2),
        "barb_back": round(float(np.mean([b[0] for b in barbs])), 2), "barb_half": round(float(np.mean([b[1] for b in barbs])), 2),
        "notch_back": round(float(np.mean(notch)), 2)}

meas = {
    "ref": "arena-25014376", "by": "noir-line-2", "ink": INK,
    "circle": {"c": [round(CX, 3), round(CY, 3)], "r": round(R, 3), "rms": round(rms_c, 3), "ellipse": [round(float(v), 3) for v in efit],
               "pen": round(pen_c, 3), "arcs": arcs},
    "starburst": {"c": [round(float(SC[0]), 3), round(float(SC[1]), 3)], "angles": [round(a, 2) for a in rays], "reach": reach,
                  "pen": round(float(np.median(ray_pens)), 3)},
    "arrows": arrows, "arrow_pen": round(float(np.median(pens)), 3),
    "head": head,
}
if SRC == "arena-25014376":
    (HERE / "measure.json").write_text(json.dumps(meas, indent=1), encoding="utf-8")
print(json.dumps({k: v for k, v in meas.items() if k != "arrows"}, indent=None))
for a in arrows:
    print(a)
