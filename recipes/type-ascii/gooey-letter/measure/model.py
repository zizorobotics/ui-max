"""Fit the fusion of the R and the dot grid on the CPU against arena-1515156's own frames.

The R's signed distance (exact, to the traced outline) is moved by each frame's offset; the dots' distance is the
nearest lattice point's minus r; the two are joined by a smooth minimum (several kinds) and cut at zero with a 1 px
ramp, the way the shader will. Every kind and k is scored by the mean |model ink - gif ink| over sample frames.

    python sketches/type-ascii/1515156-beaded-r/measure/model.py [--dots] [--fit] [--frames 0,18,30,42,50,60]
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
GIF = HERE.parent / "gif"
W = H = 640


def load(i):
    a = np.asarray(Image.open(GIF / f"{i:03d}.png").convert("RGB"), dtype=np.float64) / 255.0
    return a @ np.array([0.2126, 0.7152, 0.0722])


def seg_dist(px, py, contours):
    """Signed distance (negative inside, even-odd) from points to closed polygon contours."""
    d2 = np.full(px.shape, np.inf)
    inside = np.zeros(px.shape, dtype=bool)
    for c in contours:
        P = np.array(c)
        A = P
        B = np.roll(P, -1, axis=0)
        for (ax, ay), (bx, by) in zip(A, B):
            ex, ey = bx - ax, by - ay
            L2 = ex * ex + ey * ey
            t = np.clip(((px - ax) * ex + (py - ay) * ey) / L2, 0, 1) if L2 > 0 else 0
            qx, qy = ax + t * ex - px, ay + t * ey - py
            d2 = np.minimum(d2, qx * qx + qy * qy)
            cond = (ay > py) != (by > py)
            xint = ax + (py - ay) * ex / np.where(ey == 0, 1e-12, ey)
            inside ^= cond & (px < xint)
    d = np.sqrt(d2)
    return np.where(inside, -d, d)


def r_field(contours, pad=48):
    xs = np.arange(-pad, W + pad, dtype=np.float64)
    ys = np.arange(-pad, H + pad, dtype=np.float64)
    px, py = np.meshgrid(xs, ys)
    return seg_dist(px, py, contours), pad


def dots_field(r, cx, cy, pitch=32.0):
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float64)
    ux = (xs - cx + pitch / 2) % pitch - pitch / 2
    uy = (ys - cy + pitch / 2) % pitch - pitch / 2
    return np.hypot(ux, uy) - r


def smin(a, b, k, kind):
    if k <= 0:
        return np.minimum(a, b)
    if kind == "quad":
        h = np.maximum(k - np.abs(a - b), 0) / k
        return np.minimum(a, b) - h * h * k / 4
    if kind == "cubic":
        h = np.maximum(k - np.abs(a - b), 0) / k
        return np.minimum(a, b) - h ** 3 * k / 6
    if kind == "exp":
        m = np.minimum(a, b)
        return m - k * np.log(np.exp(-(a - m) / k) + np.exp(-(b - m) / k))
    if kind == "root":
        return 0.5 * (a + b - np.sqrt((a - b) ** 2 + k * k))
    raise ValueError(kind)


def main():
    argv = sys.argv[1:]
    frames = [int(s) for s in argv[argv.index("--frames") + 1].split(",")] if "--frames" in argv else [0, 18, 30, 42, 50, 60, 80, 100]
    if "--dots" in argv:
        L = load(60)
        ink = L < 0.5
        lab, n = ndi.label(ink)
        areas = ndi.sum(ink, lab, index=np.arange(1, n + 1))
        cy, cx = zip(*ndi.center_of_mass(1 - L, lab, index=np.arange(1, n + 1)))
        free = [(x, y, a) for x, y, a in zip(cx, cy, areas) if 150 < a < 260]
        fx = np.array([f[0] for f in free])
        fy = np.array([f[1] for f in free])
        # grey-weighted area of a free dot: its radius
        rs = []
        objs = ndi.find_objects(lab)
        for k in range(1, n + 1):
            if 150 < areas[k - 1] < 260:
                sl = objs[k - 1]
                win = (slice(max(sl[0].start - 2, 0), sl[0].stop + 2), slice(max(sl[1].start - 2, 0), sl[1].stop + 2))
                rs.append(np.sqrt((1 - L[win]).sum() / np.pi))
        print(f"{len(free)} free dots; centre mod 32: x {np.mean(fx % 32):.3f} +- {np.std(fx % 32):.3f}, y {np.mean(fy % 32):.3f} +- {np.std(fy % 32):.3f}; r (grey area) {np.median(rs):.3f}")
        return
    contours = json.load(open(HERE / "outline.json"))
    offs = json.load(open(HERE / "offsets.json"))
    D0, pad = r_field(contours)
    np.save(HERE / "rfield.npy", D0.astype(np.float32))
    refs = {i: 1 - load(i) for i in frames}
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float64)
    dR = {}
    for i in frames:
        dx, dy = offs[i]["dx"], offs[i]["dy"]
        dR[i] = ndi.map_coordinates(D0, [ys - dy + pad, xs - dx + pad], order=1, mode="constant", cval=200.0)
    cx = cy = float(argv[argv.index("--c") + 1]) if "--c" in argv else 15.5
    if "--show" in argv:
        j = argv.index("--show")
        kind, k, r = argv[j + 1], float(argv[j + 2]), float(argv[j + 3])
        dD = dots_field(r, cx, cy)
        tiles = []
        for i in frames:
            d = smin(dR[i], dD, k if kind != "exp" else k / 4, kind)
            cov = np.clip(0.5 - d, 0, 1)
            ref = refs[i]
            # red: ink in the gif only; blue: ink in the model only
            rgb = np.stack([1 - np.minimum(cov, ref), 1 - np.minimum(cov, ref), 1 - np.minimum(cov, ref)], -1)
            rgb[..., 1] -= np.clip(ref - cov, 0, 1)
            rgb[..., 2] -= np.clip(ref - cov, 0, 1)
            rgb[..., 0] -= np.clip(cov - ref, 0, 1)
            rgb[..., 1] -= np.clip(cov - ref, 0, 1)
            tiles.append((255 * rgb.clip(0, 1)).astype(np.uint8))
            print(f"frame {i}: mean |diff| {np.abs(cov - ref).mean():.4f}, gif-only ink {np.clip(ref - cov, 0, 1).sum():.0f} px, model-only {np.clip(cov - ref, 0, 1).sum():.0f} px")
        Image.fromarray(np.concatenate(tiles, axis=1)).save(HERE / "diff.png")
        print("wrote", HERE / "diff.png")
        return
    results = []
    binref = {i: refs[i] > 0.5 for i in frames}
    # score only the band round the letter, where necks form (the far dots are the same in every model)
    band = {i: (dR[i] > -6) & (dR[i] < 34) for i in frames}
    refs = {i: np.where(band[i], refs[i], 0.0) for i in frames}
    binref = {i: binref[i] & band[i] for i in frames}
    if "--gooey2" in argv:
        # finer: sigma, level, dot radius and the letter's own grow g (px, + fatter)
        S = [float(v) for v in argv[argv.index("--s") + 1].split(",")] if "--s" in argv else [4.5, 5.0, 5.5, 6.0]
        T_ = [float(v) for v in argv[argv.index("--t") + 1].split(",")] if "--t" in argv else [0.35, 0.4, 0.45]
        R0 = [float(v) for v in argv[argv.index("--r0") + 1].split(",")] if "--r0" in argv else [8.0, 8.5, 9.0]
        GG = [float(v) for v in argv[argv.index("--g") + 1].split(",")] if "--g" in argv else [-1.0, -0.5, 0.0, 0.5]
        for s in S:
            for t in T_:
                for r0 in R0:
                    dD = dots_field(r0, cx, cy)
                    for g in GG:
                        xor = 0
                        err = 0.0
                        for i in frames:
                            base = np.clip(0.5 - np.minimum(dR[i] - g, dD), 0, 1)
                            G = ndi.gaussian_filter(base, s)
                            gy, gx = np.gradient(G)
                            gm = np.hypot(gx, gy) + 1e-6
                            cov = np.clip(0.5 + (G - t) / gm, 0, 1) * band[i]
                            xor += int(((cov > 0.5) != binref[i]).sum())
                            err += np.abs(cov - refs[i]).sum() / band[i].sum()
                        results.append((xor / len(frames), err / len(frames), f"gooey sigma {s} t {t} r0 {r0} g {g}"))
    elif "--gooey" in argv:
        # blur + threshold: the letter and dots of radius r0 as coverage, a gaussian of sigma, cut at level t
        for s in [2.0, 3.0, 4.0, 5.0, 6.0]:
            for t in [0.4, 0.5, 0.6]:
                for r0 in [8.0, 8.5, 9.0, 9.5, 10.0, 11.0]:
                    dD = dots_field(r0, cx, cy)
                    xor = 0
                    err = 0.0
                    for i in frames:
                        base = np.clip(0.5 - np.minimum(dR[i], dD), 0, 1)
                        G = ndi.gaussian_filter(base, s)
                        gy, gx = np.gradient(G)
                        g = np.hypot(gx, gy) + 1e-6
                        cov = np.clip(0.5 + (G - t) / g, 0, 1) * band[i]
                        xor += int(((cov > 0.5) != binref[i]).sum())
                        err += np.abs(cov - refs[i]).sum() / band[i].sum()
                    results.append((xor / len(frames), err / len(frames), f"gooey sigma {s} t {t} r0 {r0}"))
    else:
        for r in [8.0, 8.25, 8.5]:
            dD = dots_field(r, cx, cy)
            for kind in ["quad", "cubic", "exp", "root"]:
                for k in [0, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32]:
                    if kind in ("exp", "root") and k > 20:
                        continue
                    err = 0.0
                    xor = 0
                    for i in frames:
                        d = smin(dR[i], dD, k if kind != "exp" else k / 4, kind)
                        cov = np.clip(0.5 - d, 0, 1) * band[i]
                        err += np.abs(cov - refs[i]).sum() / band[i].sum()
                        xor += int(((cov > 0.5) != binref[i]).sum())
                    results.append((xor / len(frames), err / len(frames), f"{kind} k {k} r {r}"))
    results.sort()
    for x, e, name in results[:14]:
        print(f"xor {x:8.1f} px  mean {e:.5f}  {name}")


if __name__ == "__main__":
    main()
