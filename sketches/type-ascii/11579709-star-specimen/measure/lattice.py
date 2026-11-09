"""The lattice of arena-11579709's stars, per word: the pitch and phase that put the most stars on whole cells (the
circular mean of x / pitch and y / pitch), then each star's cell (half steps kept as .5) and its residual.

    python sketches/type-ascii/11579709-star-specimen/measure/lattice.py [--show]
Writes measure/words.json: per word, its origin, pitch and the rows of cells (a half-pitch grid: '#' star, '.' none).
"""
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
S = np.array([[p[0], p[1]] for p in json.load(open(HERE / "stars.json"))])
WORDS = {"LEO": (150, 330), "GEMINI": (340, 520), "ARIES": (525, 700)}
argv = sys.argv[1:]


def phase_fit(v, pitches):
    best = None
    for p in pitches:
        z = np.exp(2j * np.pi * v / p).mean()
        if best is None or abs(z) > best[0]:
            best = (abs(z), p, (np.angle(z) / (2 * np.pi)) * p % p)
    return best


out = {}
for name, (y0, y1) in WORDS.items():
    P = S[(S[:, 1] >= y0) & (S[:, 1] < y1)]
    ps = np.arange(18.8, 20.8, 0.005)
    # the pitch from both axes together: the same lattice across and down
    best = None
    for p in ps:
        zx = np.exp(2j * np.pi * P[:, 0] / p).mean()
        zy = np.exp(2j * np.pi * P[:, 1] / p).mean()
        r = abs(zx) + abs(zy)
        if best is None or r > best[0]:
            best = (r, p, (np.angle(zx) / (2 * np.pi)) * p % p, (np.angle(zy) / (2 * np.pi)) * p % p, abs(zx), abs(zy))
    _, p, ox, oy, rx, ry = best
    # cells on a half-pitch grid from the word's first column/row
    gx = (P[:, 0] - ox) / p
    gy = (P[:, 1] - oy) / p
    hx = np.round(gx * 2) / 2
    hy = np.round(gy * 2) / 2
    res = np.hypot(gx - hx, gy - hy) * p
    half = int(((hx % 1) != 0).sum() + ((hy % 1) != 0).sum())
    print(f"{name}: {len(P)} stars, pitch {p:.3f}, phase ({ox:.2f}, {oy:.2f}), R ({rx:.3f}, {ry:.3f}), "
          f"residual median {np.median(res):.2f} max {res.max():.2f} px, half steps {half}")
    i0, j0 = int(np.floor(hx.min())), int(np.floor(hy.min()))
    cols = int(round((hx.max() - i0) * 2)) + 1
    rows = int(round((hy.max() - j0) * 2)) + 1
    grid = [["."] * cols for _ in range(rows)]
    for x, y in zip(hx, hy):
        grid[int(round((y - j0) * 2))][int(round((x - i0) * 2))] = "#"
    rows_s = ["".join(r) for r in grid]
    out[name] = {"pitch": round(float(p), 4), "origin": [round(float(ox + i0 * p), 3), round(float(oy + j0 * p), 3)],
                 "half": [round(float(p / 2), 4)] * 2, "rows": rows_s, "count": int(len(P))}
    if "--show" in argv:
        for r in rows_s:
            print("   " + r)
json.dump(out, open(HERE / "words.json", "w"), indent=1)
