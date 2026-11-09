"""Does the torus shadow itself in the gif? With the perspective fit (fit-persp.json) and the half-cell centre shift
(centre.py), marches from every lit hit point toward the light; a point whose ray meets the torus again gets tone 0.
Prints the agreement with and without shadows, per frame for the worst frames, then the light refined with shadows.

  python sketches/dither-1bit/14871647-bayer-torus/shadow.py
"""
import json
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
src = (HERE / "fit.py").read_text(encoding="utf-8").split("import sys\nif len(sys.argv)")[0]
ns = {"__file__": str(HERE / "fit.py")}
exec(compile(src, "fit.py", "exec"), ns)
f = json.load(open(HERE / "fit-persp.json"))
thr, ref, T = ns["thr"][None], ns["lit_ref"], ns["T"]
PX, OX, PY, OY = ns["PX"], ns["OX"], ns["PY"], ns["OY"]
ns["ux"] = (OX + (np.arange(77) + 1.0) * PX) / 600.0
ns["uy"] = (OY + (np.arange(77) + 1.0) * PY) / 600.0
major, minor, view, tilt, start, dist = f["major"], f["minor"], f["view"], f["tilt"], f["start"], f["dist"]

# hit points (world) for every cell: re-run the march to get t, then the points
fr = np.arange(T, dtype=np.float64)
sx = np.broadcast_to(((ns["ux"] - 0.5) * view)[None, None, :], (T, 77, 77))
sy = np.broadcast_to((-(ns["uy"] - 0.5) * view)[None, :, None], (T, 77, 77))
ln = np.sqrt(sx * sx + sy * sy + dist * dist)
dx, dy, dz = sx / ln, sy / ln, -dist / ln
a = 2 * np.pi * (fr / T + start)
c, s = np.cos(a)[:, None, None], np.sin(a)[:, None, None]
ct, st = np.cos(tilt), np.sin(tilt)


def sd(x, y, z):
    p1x, p1y, p1z = c * x - s * z, y, s * x + c * z
    qx, qy, qz = p1x, ct * p1y - st * p1z, st * p1y + ct * p1z
    return np.sqrt((np.sqrt(qx * qx + qy * qy) - major) ** 2 + qz * qz) - minor


t = np.zeros(sx.shape)
hit = np.zeros(sx.shape, bool)
alive = np.ones(sx.shape, bool)
for _ in range(200):
    d = sd(dx * t, dy * t, dist + dz * t)
    nh = alive & (d < 2e-4)
    hit |= nh
    alive &= ~nh
    t = np.where(alive, t + d, t)
    alive &= t < dist + 2
px_, py_, pz_ = dx * t, dy * t, dist + dz * t
h2, n = ns["render"](major, minor, view, tilt, start, dist=dist)


def agree_with(l, gain, gamma, shadows):
    l = np.asarray(l, float) / np.linalg.norm(l)
    dd = np.clip(n @ l, 0, 1)
    if shadows:
        # march toward the light from just off the surface
        ox_, oy_, oz_ = px_ + n[..., 0] * 2e-3, py_ + n[..., 1] * 2e-3, pz_ + n[..., 2] * 2e-3
        u = np.full(sx.shape, 4e-3)
        sh = np.zeros(sx.shape, bool)
        live = hit & (dd > 0)
        for _ in range(120):
            d = sd(ox_ + l[0] * u, oy_ + l[1] * u, oz_ + l[2] * u)
            blocked = live & (d < 2e-4)
            sh |= blocked
            live &= ~blocked
            u = np.where(live, u + d, u)
            live &= u < 3.0
        dd = np.where(sh, 0.0, dd)
    tone = np.where(hit, np.clip(gain * dd ** gamma, 0, 1), 1.0)
    pred = thr < tone
    return (pred == ref).mean(), (pred == ref).mean(axis=(1, 2))


a0, per0 = agree_with(f["light"], f["gain"], f["gamma"], False)
a1, per1 = agree_with(f["light"], f["gain"], f["gamma"], True)
print("no shadows %.4f, shadows %.4f" % (a0, a1))
worst = np.argsort(per0)[:8]
print("worst frames without -> with shadows:", " ".join("%d: %.3f -> %.3f" % (k, per0[k], per1[k]) for k in sorted(worst)))
