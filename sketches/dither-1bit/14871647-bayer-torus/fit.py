"""Fits the torus, its turn and its light to the gif's own cells.

The gif is a 77-cell render, screened by the 8 x 8 Bayer matrix (screen.py: the standard matrix at offset 2, 2) and
enlarged. This renders the same torus in numpy at every cell centre of every frame (the shader's own maths: an
orthographic ray, the turn about the vertical axis, the tilt), shades it tone = gain * max(n.l, 0) ^ gamma, screens it
with the measured matrix and counts the cells that agree with the gif. Searches the light direction, gain and gamma, then
the geometry (view, tilt, the start of the turn) around the dither-ring template's values.

  python sketches/dither-1bit/14871647-bayer-torus/fit.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
T = 54
PX, OX, PY, OY = 7.786, 0.243, 7.7925, -0.0075
cx = np.floor(OX + (np.arange(77) + 0.5) * PX).astype(int)
cy = np.floor(OY + (np.arange(77) + 0.5) * PY).astype(int)
g = np.stack([np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64)[cy][:, cx] for k in range(T)])
lit_ref = g > 0.5 * np.median(g[g > 100])
scr = np.array(json.load(open(HERE / "screen.json"))["screen"]["matrix"], dtype=np.float64)
iy, ix = np.meshgrid(np.arange(77), np.arange(77), indexing="ij")
thr = (scr[iy % 8, ix % 8] + 0.5) / 64.0
# cell centres in document px -> the shader's xy
ux = (OX + (np.arange(77) + 0.5) * PX) / 600.0
uy = (OY + (np.arange(77) + 0.5) * PY) / 600.0


def render(major, minor, view, tilt, start, turns=1.0, frames=range(T), dist=None):
    """hit mask and world normals at every cell centre, per frame; dist: a perspective camera at (0, 0, dist) looking at
    the image plane z = 0 (None: orthographic rays along -z)"""
    if dist is not None:
        return render_persp(major, minor, view, tilt, start, turns, frames, dist)
    fr = np.array(list(frames), dtype=np.float64)
    X = np.broadcast_to(((ux - 0.5) * view)[None, None, :], (len(fr), 77, 77)).copy()
    Y = np.broadcast_to((-(uy - 0.5) * view)[None, :, None], (len(fr), 77, 77)).copy()
    a = 2 * np.pi * (fr / T * turns + start)
    c = np.cos(a)[:, None, None]
    s = np.sin(a)[:, None, None]
    ct, st = np.cos(tilt), np.sin(tilt)

    def local(x, y, z):
        p1x, p1y, p1z = c * x - s * z, y, s * x + c * z
        return p1x, ct * p1y - st * p1z, st * p1y + ct * p1z

    z = np.full(X.shape, 2.0)
    hit = np.zeros(X.shape, bool)
    alive = np.ones(X.shape, bool)
    for _ in range(160):
        qx, qy, qz = local(X, Y, z)
        d = np.sqrt((np.sqrt(qx * qx + qy * qy) - major) ** 2 + qz * qz) - minor
        newhit = alive & (d < 2e-4)
        hit |= newhit
        alive &= ~newhit
        z = np.where(alive, z - d, z)
        alive &= z > -2.0
        if not alive.any():
            break
    qx, qy, qz = local(X, Y, z)
    rr = np.sqrt(qx * qx + qy * qy) + 1e-12
    nx, ny, nz = qx - major * qx / rr, qy - major * qy / rr, qz
    nl = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12
    nx, ny, nz = nx / nl, ny / nl, nz / nl
    # back to the world: inverse tilt, then inverse turn
    p1x, p1y, p1z = nx, ct * ny + st * nz, -st * ny + ct * nz
    wx, wy, wz = c * p1x + s * p1z, p1y, -s * p1x + c * p1z
    return hit, np.stack([wx, wy, wz], -1)


def render_persp(major, minor, view, tilt, start, turns, frames, dist):
    fr = np.array(list(frames), dtype=np.float64)
    sx = np.broadcast_to(((ux - 0.5) * view)[None, None, :], (len(fr), 77, 77))
    sy = np.broadcast_to((-(uy - 0.5) * view)[None, :, None], (len(fr), 77, 77))
    ln = np.sqrt(sx * sx + sy * sy + dist * dist)
    dx, dy, dz = sx / ln, sy / ln, -dist / ln
    a = 2 * np.pi * (fr / T * turns + start)
    c = np.cos(a)[:, None, None]
    s = np.sin(a)[:, None, None]
    ct, st = np.cos(tilt), np.sin(tilt)

    def local(x, y, z):
        p1x, p1y, p1z = c * x - s * z, y, s * x + c * z
        return p1x, ct * p1y - st * p1z, st * p1y + ct * p1z

    t = np.zeros(sx.shape)
    hit = np.zeros(sx.shape, bool)
    alive = np.ones(sx.shape, bool)
    for _ in range(200):
        qx, qy, qz = local(dx * t, dy * t, dist + dz * t)
        d = np.sqrt((np.sqrt(qx * qx + qy * qy) - major) ** 2 + qz * qz) - minor
        newhit = alive & (d < 2e-4)
        hit |= newhit
        alive &= ~newhit
        t = np.where(alive, t + d, t)
        alive &= t < dist + 2.0
        if not alive.any():
            break
    qx, qy, qz = local(dx * t, dy * t, dist + dz * t)
    rr = np.sqrt(qx * qx + qy * qy) + 1e-12
    nx, ny, nz = qx - major * qx / rr, qy - major * qy / rr, qz
    nl = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12
    nx, ny, nz = nx / nl, ny / nl, nz / nl
    p1x, p1y, p1z = nx, ct * ny + st * nz, -st * ny + ct * nz
    wx, wy, wz = c * p1x + s * p1z, p1y, -s * p1x + c * p1z
    return hit, np.stack([wx, wy, wz], -1)


def score(hit, n, light, gain, gamma, sel=slice(None)):
    l = np.asarray(light, dtype=np.float64)
    l = l / np.linalg.norm(l)
    d = np.clip(n @ l, 0, 1)
    tone = np.where(hit, np.clip(gain * d ** gamma, 0, 1), 1.0)
    pred = thr[None] < tone
    return (pred == lit_ref[sel]).mean()


def light_refine(hit, n, l, gain, gamma, sel=slice(None)):
    """the fine part of the light search only, from a given light"""
    l = np.array(l, dtype=np.float64)
    sc0 = score(hit, n, l, gain, gamma, sel)
    for step in (0.04, 0.015, 0.005):
        improved = True
        while improved:
            improved = False
            for k in range(3):
                for sgn in (-1, 1):
                    l2 = l.copy()
                    l2[k] += sgn * step
                    l2 /= np.linalg.norm(l2)
                    sc = score(hit, n, l2, gain, gamma, sel)
                    if sc > sc0:
                        sc0, l, improved = sc, l2, True
            for gain2, gamma2 in ((gain - step, gamma), (gain + step, gamma), (gain, gamma - step), (gain, gamma + step)):
                sc = score(hit, n, l, gain2, gamma2, sel)
                if sc > sc0:
                    sc0, gain, gamma, improved = sc, gain2, gamma2, True
    return sc0, l, gain, gamma


def light_search(hit, n, sel=slice(None), base=None):
    best = (0, None)
    for el in np.radians(np.arange(-80, 81, 10)):
        for az in np.radians(np.arange(0, 360, 10)):
            l = (np.cos(el) * np.cos(az), np.cos(el) * np.sin(az), np.sin(el))
            sc = score(hit, n, l, 0.6, 0.45, sel)
            if sc > best[0]:
                best = (sc, l)
    l0 = np.array(best[1])
    for gain in (0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0):
        for gamma in (0.3, 0.4, 0.5, 0.6, 0.8, 1.0):
            sc = score(hit, n, l0, gain, gamma, sel)
            if sc > best[0] or (best[1] is not None and len(best) == 2):
                pass
            if sc > best[0]:
                best = (sc, tuple(l0), gain, gamma)
    if len(best) == 2:
        best = (best[0], best[1], 0.6, 0.45)
    # fine direction around the best
    sc0, l, gain, gamma = best
    l = np.array(l)
    for step in (0.08, 0.03, 0.01):
        improved = True
        while improved:
            improved = False
            for k in range(3):
                for sgn in (-1, 1):
                    l2 = l.copy()
                    l2[k] += sgn * step
                    l2 /= np.linalg.norm(l2)
                    sc = score(hit, n, l2, gain, gamma, sel)
                    if sc > sc0:
                        sc0, l, improved = sc, l2, True
        for gain2 in (gain - 0.05, gain + 0.05):
            for gamma2 in (gamma - 0.05, gamma + 0.05):
                sc = score(hit, n, l, gain2, gamma2, sel)
                if sc > sc0:
                    sc0, gain, gamma = sc, gain2, gamma2
    return sc0, l, gain, gamma


import sys
if len(sys.argv) > 1 and sys.argv[1] == "persp":
    # a perspective camera: the camera distance first (the light refined at each), then the geometry by coordinate descent
    f0 = json.load(open(HERE / "fit.json"))
    sub = range(0, T, 3)
    sel = slice(0, T, 3)
    l, gain, gamma = f0["light"], f0["gain"], f0["gamma"]
    p = {k: f0[k] for k in ("view", "tilt", "start", "major", "minor")}
    best = None
    for dist in (2.5, 3.0, 3.5, 4.0, 5.0, 6.0, 8.0, 12.0):
        h, nn = render(p["major"], p["minor"], p["view"], p["tilt"], p["start"], frames=sub, dist=dist)
        r = light_refine(h, nn, l, gain, gamma, sel)
        print("  dist %.1f -> %.4f" % (dist, r[0]), flush=True)
        if best is None or r[0] > best[0][0]:
            best = (r, dist)
    cur, dist = best
    p["dist"] = dist
    steps = {"dist": dist * 0.15, "view": 0.03, "tilt": 0.04, "start": 0.006, "major": 0.015, "minor": 0.01}
    for rnd in range(3):
        for k in steps:
            for sgn in (-1, 1):
                q = dict(p)
                q[k] = p[k] + sgn * steps[k]
                h, nn = render(q["major"], q["minor"], q["view"], q["tilt"], q["start"], frames=sub, dist=q["dist"])
                r = light_refine(h, nn, cur[1], cur[2], cur[3], sel)
                if r[0] > cur[0]:
                    p, cur = q, r
                    print("  %s -> %.4f  %.4f" % (k, q[k], r[0]), flush=True)
        steps = {k: v * 0.5 for k, v in steps.items()}
    h, nn = render(p["major"], p["minor"], p["view"], p["tilt"], p["start"], dist=p["dist"])
    s_all, l, gain, gamma = light_refine(h, nn, cur[1], cur[2], cur[3])
    out = dict({k: round(float(v), 4) for k, v in p.items()}, light=[round(float(v), 4) for v in l], gain=round(float(gain), 3),
               gamma=round(float(gamma), 3), agreement=round(float(s_all), 4))
    print("perspective:", out)
    json.dump(out, open(HERE / "fit-persp.json", "w"), indent=1)
    print("-> fit-persp.json")
    sys.exit(0)
if len(sys.argv) > 1 and sys.argv[1] == "refine":
    # coordinate descent from fit.json: geometry steps, each with the light refined on every third frame
    f0 = json.load(open(HERE / "fit.json"))
    keys = ["view", "tilt", "start", "major", "minor"]
    p = {k: f0[k] for k in keys}
    steps = {"view": 0.03, "tilt": 0.04, "start": 0.006, "major": 0.015, "minor": 0.01}
    l, gain, gamma = f0["light"], f0["gain"], f0["gamma"]
    sub = range(0, T, 3)
    sel = slice(0, T, 3)

    def ev(pp, l, gain, gamma):
        h, nn = render(pp["major"], pp["minor"], pp["view"], pp["tilt"], pp["start"], frames=sub)
        return light_refine(h, nn, l, gain, gamma, sel)

    cur = ev(p, l, gain, gamma)
    print("start", p, "%.4f" % cur[0], flush=True)
    for rnd in range(4):
        for k in keys:
            for sgn in (-1, 1):
                q = dict(p)
                q[k] = p[k] + sgn * steps[k]
                r = ev(q, cur[1], cur[2], cur[3])
                if r[0] > cur[0]:
                    p, cur = q, r
                    print("  %s -> %.4f  %.4f" % (k, q[k], r[0]), flush=True)
        steps = {k: v * 0.5 for k, v in steps.items()}
    h, nn = render(p["major"], p["minor"], p["view"], p["tilt"], p["start"])
    s_all, l, gain, gamma = light_refine(h, nn, cur[1], cur[2], cur[3])
    out = dict({k: round(float(v), 4) for k, v in p.items()}, light=[round(float(v), 4) for v in l], gain=round(float(gain), 3),
               gamma=round(float(gamma), 3), agreement=round(float(s_all), 4))
    per = [round(float(((thr[None] < np.where(h, np.clip(gain * np.clip(nn @ (l / np.linalg.norm(l)), 0, 1) ** gamma, 0, 1), 1.0)) == lit_ref)[k].mean()), 3) for k in (0, 7, 14, 27, 40)]
    print("refined:", out, "frames 0, 7, 14, 27, 40:", per)
    json.dump(out, open(HERE / "fit.json", "w"), indent=1)
    print("-> fit.json")
    sys.exit(0)

tmpl = dict(major=0.665, minor=0.215, view=2.29, tilt=0.12, start=0.0)
hit, n = render(**tmpl)
lt = np.array([-0.7, -0.6, 0.38])
print("template as is (light %s, srgb(0.25 n.l) ~ 0.59 d^0.42): agreement %.4f" % (lt, score(hit, n, lt, 0.59, 0.42)))
# which way does it turn: the template's direction against the other
for turns in (1.0, -1.0):
    h, nn = render(turns=turns, **tmpl)
    print("turns %+.0f: light search -> %.4f" % (turns, light_search(h, nn)[0]))
sub = range(0, T, 3)
best = None
for view in (2.25, 2.29, 2.33):
    for tilt in (0.0, 0.08, 0.16):
        for start in (-0.01, 0.0, 0.01):
            h, nn = render(0.665, 0.215, view, tilt, start, frames=sub)
            sc, l, gain, gamma = light_search(h, nn, sel=slice(0, T, 3))
            if best is None or sc > best[0]:
                best = (sc, view, tilt, start, l, gain, gamma)
            print("  view %.2f tilt %.2f start %+.2f -> %.4f" % (view, tilt, start, sc), flush=True)
sc, view, tilt, start, l, gain, gamma = best
# the tube and ring radii around the best
for major in (0.645, 0.665, 0.685):
    for minor in (0.205, 0.215, 0.225):
        h, nn = render(major, minor, view, tilt, start, frames=sub)
        s2 = score(h, nn, l, gain, gamma, slice(0, T, 3))
        if s2 > sc:
            sc, best = s2, (s2, view, tilt, start, l, gain, gamma, major, minor)
major, minor = (best[7], best[8]) if len(best) > 7 else (0.665, 0.215)
h, nn = render(major, minor, view, tilt, start)
s_all, l, gain, gamma = light_search(h, nn)
out = {"major": major, "minor": minor, "view": view, "tilt": tilt, "start": start, "light": [round(float(v), 4) for v in l],
       "gain": round(float(gain), 3), "gamma": round(float(gamma), 3), "agreement": round(float(s_all), 4)}
print("best:", out)
json.dump(out, open(HERE / "fit.json", "w"), indent=1)
print("-> fit.json")
