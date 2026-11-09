"""Measure every mark of a flat reference into shape data (made for arena-3284909, periods from every font on a hard drive).

    python fit.py [<image> <piece.json>] [--system periods] [--count 100] [--light | --dark] [--report]

Paths are relative to the repo root; the defaults are arena-3284909's preview and the piece beside this file. Marks are
the rarer tone unless --light / --dark says which. A round mark is an ellipse fitted by its coverage moments (centre, the
two semi-axes and the tilt: an italic face's period leans); a mark the ellipse does not fit (residual above QUAD) is a
convex polygon from its straight edges (sub-pixel edge points from the coverage and its gradient; each edge a peak of
the normal-angle histogram, fitted by total least squares; corners where neighbouring edges meet; a coarse and two finer
angle windows, the best fit kept). A mark whose moments equal another's (the same font's period in another cell) and
fits worse takes its twin's outline, moved. --report prints every fit and its residual (mean |coverage difference| per
covered px: 0.02-0.03 is a JPEG's own edge noise). It writes the shapes into the system's "shapes" in the document.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
REF = "collection/arena/generative-grn2fc5wch4/3284909-periods-from-every-font-on-my-hard-drive/preview.jpg"
QUAD = 0.06          # mean |coverage difference| per covered px above which the ellipse is not the mark's shape
SS = 6               # supersamples per axis when rasterising a fit to score it


def coverage(path, light=None):
    rgb = np.asarray(Image.open(path).convert("RGB"), np.float32) / 255
    g = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    if light is None:
        light = (g > 0.5).mean() < 0.5
    lo, hi = float(np.percentile(g, 2)), float(np.percentile(g, 98))
    c = np.clip((g - lo) / (hi - lo), 0, 1)
    return c if light else 1 - c


def raster(inside, x0, y0, w, h):
    """coverage of a region under a point predicate, SS x SS samples per pixel"""
    o = (np.arange(SS) + 0.5) / SS
    xs = x0 + np.arange(w)[:, None] + o[None, :]
    ys = y0 + np.arange(h)[:, None] + o[None, :]
    X = xs.reshape(1, w, 1, SS)
    Y = ys.reshape(h, 1, SS, 1)
    return inside(np.broadcast_to(X, (h, w, SS, SS)), np.broadcast_to(Y, (h, w, SS, SS))).mean(axis=(2, 3))


def fit_ellipse(w, x0, y0):
    h_, w_ = w.shape
    ys, xs = np.mgrid[0:h_, 0:w_].astype(np.float64)
    xs += x0 + 0.5
    ys += y0 + 0.5
    A = w.sum()
    cx, cy = (w * xs).sum() / A, (w * ys).sum() / A
    cxx = (w * (xs - cx) ** 2).sum() / A
    cyy = (w * (ys - cy) ** 2).sum() / A
    cxy = (w * (xs - cx) * (ys - cy)).sum() / A
    ev, vec = np.linalg.eigh(np.array([[cxx, cxy], [cxy, cyy]]))
    a, b = 2 * math.sqrt(ev[1]), 2 * math.sqrt(ev[0])
    ang = math.degrees(math.atan2(vec[1, 1], vec[0, 1]))      # major axis, clockwise on screen (y down)
    ang = (ang + 90) % 180 - 90
    t = math.radians(ang)
    c, s = math.cos(t), math.sin(t)

    def inside(X, Y):
        u = (X - cx) * c + (Y - cy) * s
        v = -(X - cx) * s + (Y - cy) * c
        return (u / a) ** 2 + (v / b) ** 2 <= 1

    fit = raster(inside, x0, y0, w_, h_)
    return {"at": [cx, cy], "r": [a, b], "rotate": ang, "area": A, "res": float(np.abs(fit - w).sum() / A)}


def fit_quad(w, x0, y0, min_pts=10, halfwidth=6.0):
    """a convex polygon from the mark's straight edges: sub-pixel edge points with outward normals; the edges are the
    peaks of the normal-angle histogram (a straight run piles its points into one angle, a rounded corner spreads
    them), each fitted as a line by total least squares; corners where consecutive lines meet (TL first, clockwise)"""
    sm = ndi.gaussian_filter(w, 0.8)
    gy, gx = np.gradient(sm)
    mag = np.hypot(gx, gy)
    h_, w_ = w.shape
    ys, xs = np.mgrid[0:h_, 0:w_].astype(np.float64)
    edge = (w > 0.12) & (w < 0.88) & (mag > 0.08)
    nx, ny = -gx[edge] / mag[edge], -gy[edge] / mag[edge]      # outward normals
    d = (w[edge] - 0.5) / np.maximum(mag[edge], 0.2)
    px = xs[edge] + x0 + 0.5 + nx * d
    py = ys[edge] + y0 + 0.5 + ny * d
    phi = np.degrees(np.arctan2(ny, nx))
    free = np.ones(len(phi), bool)
    lines = []
    for _ in range(8):                                         # at most an octagon
        grid = np.arange(-180, 180, 1.0)
        dev = (phi[None, free] - grid[:, None] + 180) % 360 - 180
        counts = (np.abs(dev) < halfwidth).sum(1)
        best = int(np.argmax(counts))
        if counts[best] < min_pts:
            break
        sel = np.zeros(len(phi), bool)
        sel[free] = np.abs((phi[free] - grid[best] + 180) % 360 - 180) < halfwidth
        ang = np.degrees(np.arctan2(ny[sel].mean(), nx[sel].mean()))
        P = np.stack([px[sel], py[sel]], 1)
        c = P.mean(0)
        u, s, vt = np.linalg.svd(P - c)
        lines.append((ang, c, vt[0]))
        free &= np.abs((phi - ang + 180) % 360 - 180) >= 2 * halfwidth
    lines.sort(key=lambda l: l[0])                              # by normal angle: consecutive edges round the mark

    def meet(l1, l2):
        (_, p, d1), (_, q, d2) = l1, l2
        M = np.array([d1, -d2]).T
        t = np.linalg.solve(M, q - p)
        return p + t[0] * d1

    pts = [meet(lines[i - 1], lines[i]) for i in range(len(lines))]
    k0 = int(np.argmin([x + y for x, y in pts]))                # start at the top-left corner
    pts = pts[k0:] + pts[:k0]
    poly = np.array(pts)

    def inside(X, Y):
        ok = np.ones(X.shape, bool)
        for i in range(len(poly)):
            (ax, ay), (bx, by) = poly[i], poly[(i + 1) % len(poly)]
            ok &= (bx - ax) * (Y - ay) - (by - ay) * (X - ax) >= 0   # clockwise on screen (y down)
        return ok

    fit = raster(inside, x0, y0, w_, h_)
    return {"points": [[float(x), float(y)] for x, y in pts], "res": float(np.abs(fit - w).sum() / w.sum())}


def marks(path, light=None):
    cov = coverage(path, light)
    lab, n = ndi.label(cov > 0.5, structure=np.ones((3, 3), bool))
    out = []
    for k, sl in enumerate(ndi.find_objects(lab), start=1):
        ys, xs = sl
        if (lab[sl] == k).sum() < 50:
            continue
        a, b = max(ys.start - 3, 0), min(ys.stop + 3, cov.shape[0])
        c, d = max(xs.start - 3, 0), min(xs.stop + 3, cov.shape[1])
        near = ndi.binary_dilation(lab[a:b, c:d] == k, iterations=2)
        w = np.where(near, cov[a:b, c:d], 0).astype(np.float64)
        w[w < 0.03] = 0
        e = fit_ellipse(w, c, a)
        m = {"ellipse": e, "box": [c, a, d, b]}
        if e["res"] > QUAD:                                    # a coarse and a fine angle window; the better fit wins
            m["quad"] = min((fit_quad(w, c, a), fit_quad(w, c, a, min_pts=6, halfwidth=3.5),
                             fit_quad(w, c, a, min_pts=4, halfwidth=2.5)), key=lambda q: q["res"])
        out.append(m)
    out.sort(key=lambda m: m["ellipse"]["at"][1])                # rows: a new one where the centres jump half a mark
    gap = 0.5 * float(np.median([m["box"][3] - m["box"][1] for m in out])) if out else 1
    row = 0
    for i, m in enumerate(out):
        if i and m["ellipse"]["at"][1] - out[i - 1]["ellipse"]["at"][1] > gap:
            row += 1
        m["row"] = row
    out.sort(key=lambda m: (m["row"], m["ellipse"]["at"][0]))
    col = 0
    for i, m in enumerate(out):
        col = col + 1 if i and m["row"] == out[i - 1]["row"] else 0
        m["col"] = col
    return out


def twins(ms):
    """the same font's period comes back in other cells (equal moments): a weak polygon fit borrows its twin's better
    one, moved by the difference of their centroids"""
    quads = [m for m in ms if "quad" in m]
    for m in quads:
        e = m["ellipse"]
        for t in quads:
            f = t["ellipse"]
            same = (abs(e["r"][0] - f["r"][0]) < 0.15 and abs(e["r"][1] - f["r"][1]) < 0.15
                    and abs(e["rotate"] - f["rotate"]) < 2)
            if t is not m and same and t["quad"]["res"] < m["quad"]["res"] - 0.01:
                dx, dy = e["at"][0] - f["at"][0], e["at"][1] - f["at"][1]
                m["quad"] = {"points": [[x + dx, y + dy] for x, y in t["quad"]["points"]], "res": t["quad"]["res"],
                             "twin": True}


def shapes(ms):
    r2 = lambda v: round(float(v), 2)
    twins(ms)
    out = []
    for m in ms:
        row, col = m["row"], m["col"]
        if "quad" in m and m["quad"]["res"] < m["ellipse"]["res"]:
            out.append({"shape": "polygon", "points": [[r2(x), r2(y)] for x, y in m["quad"]["points"]],
                        "note": f"r{row + 1}c{col + 1} polygon" + (", its twin's outline" if m["quad"].get("twin") else "")})
        else:
            e = m["ellipse"]
            s = {"shape": "ellipse", "at": [r2(e["at"][0]), r2(e["at"][1])], "r": [r2(e["r"][0]), r2(e["r"][1])]}
            if abs(e["r"][0] - e["r"][1]) > 0.4 and abs(e["rotate"]) > 0.5:
                s["rotate"] = r2(e["rotate"])
            out.append(s)
    return out


def main(argv):
    opt = lambda name, dflt=None: argv[argv.index("--" + name) + 1] if "--" + name in argv else dflt
    vals = {opt("system"), opt("count")}
    pos = [a for a in argv if not a.startswith("--") and a not in vals]
    img = Path(pos[0]) if pos else ROOT / REF
    doc_path = Path(pos[1]) if len(pos) > 1 else HERE / "piece.json"
    img, doc_path = (p if p.is_absolute() else ROOT / p for p in (img, doc_path))
    light = True if "--light" in argv else False if "--dark" in argv else None
    ms = marks(img, light)
    if opt("count") and len(ms) != int(opt("count")):
        raise SystemExit(f"fit: expected {opt('count')} marks, found {len(ms)}")
    if "--report" in argv:
        for m in ms:
            e = m["ellipse"]
            q = (f"  poly {len(m['quad']['points'])} sides res {m['quad']['res']:.3f} "
                 + " ".join(f"({x:.1f},{y:.1f})" for x, y in m["quad"]["points"])) if "quad" in m else ""
            print(f"r{m['row'] + 1}c{m['col'] + 1:<3} at ({e['at'][0]:7.2f}, {e['at'][1]:7.2f})  r [{e['r'][0]:5.2f}, {e['r'][1]:5.2f}]"
                  f"  rot {e['rotate']:6.1f}  res {e['res']:.3f}{q}")
        return
    doc = json.loads(doc_path.read_text(encoding="utf-8"))
    doc["systems"][opt("system", "periods")]["shapes"] = shapes(ms)
    doc_path.write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    print(f"fit: {len(ms)} marks written to {doc_path}")


if __name__ == "__main__":
    main(sys.argv[1:])
