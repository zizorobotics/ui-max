"""Split arena-11579709's stars into letters (stars of one letter touch: single linkage at `--link` px) and fit each
letter its own lattice: one pitch for the whole specimen (searched), a phase per letter (circular mean), each star's
cell on a half-pitch grid and its residual.

    python sketches/type-ascii/11579709-star-specimen/measure/letters.py [--link 29] [--show]
Writes measure/letters.json: per letter its stars' cells, origin (cell 0, 0 centre, pixel-index coordinates) and pitch.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.sparse.csgraph import connected_components

HERE = Path(__file__).resolve().parent
S = np.array([[p[0], p[1]] for p in json.load(open(HERE / "stars.json"))])
argv = sys.argv[1:]
LINK = float(argv[argv.index("--link") + 1]) if "--link" in argv else 29.0

D = np.sqrt(((S[:, None, :] - S[None, :, :]) ** 2).sum(-1))
n, lab = connected_components(D <= LINK, directed=False)
groups = sorted([S[lab == k] for k in range(n)], key=lambda g: (round(g[:, 1].mean() / 150), g[:, 0].mean()))
print(f"{n} letters (link {LINK} px): sizes {[len(g) for g in groups]}")


def fit_phase(G, p):
    zx = np.exp(2j * np.pi * G[:, 0] / p).mean()
    zy = np.exp(2j * np.pi * G[:, 1] / p).mean()
    return (np.angle(zx) / (2 * np.pi)) * p % p, (np.angle(zy) / (2 * np.pi)) * p % p, abs(zx), abs(zy)


# one pitch for the specimen: the one that puts every letter's stars on whole or half cells best
best = None
for p in np.arange(18.8, 20.8, 0.005):
    tot = 0.0
    for G in groups:
        ox, oy, rx, ry = fit_phase(G, p / 2)   # half-pitch lattice: half steps count as on it
        tot += (rx + ry) * len(G)
    if best is None or tot > best[0]:
        best = (tot, p)
P = best[1]
print(f"specimen pitch {P:.3f} px (half {P / 2:.3f})")
out = []
for gi, G in enumerate(groups):
    ox, oy, rx, ry = fit_phase(G, P / 2)
    gx = (G[:, 0] - ox) / (P / 2)
    gy = (G[:, 1] - oy) / (P / 2)
    ix, iy = np.round(gx).astype(int), np.round(gy).astype(int)
    res = np.hypot(gx - ix, gy - iy) * P / 2
    i0, j0 = ix.min(), iy.min()
    cols, rows = ix.max() - i0 + 1, iy.max() - j0 + 1
    grid = [["."] * cols for _ in range(rows)]
    for a, b in zip(ix - i0, iy - j0):
        grid[b][a] = "#"
    rs = ["".join(r) for r in grid]
    # half steps: stars whose cell is odd in x or y relative to the letter's majority parity
    par = ((ix - i0) % 2) * 2 + ((iy - j0) % 2)
    major = np.bincount(par, minlength=4).argmax()
    odd = int((par != major).sum())
    origin = [float(ox + i0 * P / 2), float(oy + j0 * P / 2)]
    print(f"letter {gi}: {len(G)} stars, x {G[:, 0].min():.0f}-{G[:, 0].max():.0f}, y {G[:, 1].min():.0f}-{G[:, 1].max():.0f}, "
          f"R ({rx:.3f}, {ry:.3f}), residual median {np.median(res):.2f} max {res.max():.2f}, off-parity {odd}")
    if "--show" in argv:
        for r in rs:
            print("    " + r)
    out.append({"origin": [round(v, 3) for v in origin], "pitch": round(float(P / 2), 4), "rows": rs, "count": int(len(G)),
                "residual_max": round(float(res.max()), 2)})
json.dump({"pitch": round(float(P), 4), "letters": out}, open(HERE / "letters.json", "w"), indent=1)
