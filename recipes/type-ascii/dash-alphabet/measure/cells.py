"""Read arena-10025454's dash lattice and every dash's tone off the frame.

Columns: one global lattice x = x0 + j * px (every 12th column empty: the gutter between letter cells), fitted to the
column profile's peaks. Rows: per letter row, y = top + (k + 0.5) * py, k = 0..8. Each dash's tone is the mean luma
inside the middle of its slanted body (lean: the top `lean` px right of the bottom over the dash height).

    python sketches/type-ascii/10025454-dash-alphabet/measure/cells.py [--lean 5.3] [--show]
Writes measure/cells.json: {x0, px, rows: [top...], py, lean, tones: [[row][col]]}.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/10025454-de-la-lorraine-lastique/preview.jpg"
L = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float64) @ np.array([0.2126, 0.7152, 0.0722]) / 255.0
argv = sys.argv[1:]
LEAN = float(argv[argv.index("--lean") + 1]) if "--lean" in argv else 5.3
BANDS = [(48, 247), (260, 459), (472, 670)]


def peaks(p, lo=0.08):
    out = []
    for i in range(1, len(p) - 1):
        if p[i] >= p[i - 1] and p[i] > p[i + 1] and p[i] > lo:
            den = p[i - 1] - 2 * p[i] + p[i + 1]
            out.append(i + (0.5 * (p[i - 1] - p[i + 1]) / den if den < 0 else 0.0))
    return np.array(out)


# columns: peaks of the column profile over all three letter rows
prof = sum(L[a:b, :].mean(0) for a, b in BANDS) / 3
pk = peaks(ndi.gaussian_filter1d(prof, 1.0))
# index them on a lattice of ~9.65 with every 12th column empty
p0 = 9.65
x0 = pk[0]
idx = np.round((pk - x0) / p0).astype(int)
A = np.vstack([np.ones_like(idx), idx]).T
sol, *_ = np.linalg.lstsq(A, pk, rcond=None)
x0, px = sol
res = pk - (x0 + px * idx)
print(f"columns: {len(pk)} peaks, x0 {x0:.3f}, pitch {px:.4f}, residual rms {np.sqrt((res ** 2).mean()):.3f} px, max {np.abs(res).max():.2f}")
empty = sorted(set(range(idx.max() + 1)) - set(idx.tolist()))
print("empty columns:", empty)

# rows: the dash rows of each letter row; the profile along the slanted columns shows the gaps between dashes
tops = []
py_all = []
for a, b in BANDS:
    ys = np.arange(a - 15, b + 15)
    acc = np.zeros(len(ys))
    for j in range(idx.max() + 1):
        if j in empty:
            continue
        xc = x0 + px * j
        for t, y in enumerate(ys):
            # along the dash axis: x shifts by -LEAN/22 per px down (the top leans right)
            x = xc - (y - (a + b) / 2) * (LEAN / 22.0) * 0  # the axis offset is the same for every row: average only
            acc[t] += ndi.map_coordinates(L, [[y], [xc]], order=1)[0]
    # gaps are minima of acc; fit a 9-row lattice by brute force over (top, py)
    best = None
    for py in np.arange(21.6, 22.7, 0.02):
        for top in np.arange(a - 6, a + 6, 0.1):
            g = top + py * np.arange(10)   # the 10 edges of 9 dash rows
            v = np.interp(g, ys, acc).sum()
            if best is None or v < best[0]:
                best = (v, top, py)
    tops.append(best[1])
    py_all.append(best[2])
    print(f"letter row {a}-{b}: top {best[1]:.2f}, row pitch {best[2]:.3f}")
py = float(np.mean(py_all))
if "--py" in argv:
    # the autocorrelation's row pitch (grid.py: 22.11-22.19 in all three letter rows) and the letter rows' outer edges
    py = float(argv[argv.index("--py") + 1])
    tops = [float(v) for v in argv[argv.index("--tops") + 1].split(",")]
    print(f"rows set: pitch {py}, tops {tops}")

# tones: mean luma in the middle of each dash body (a 3 px wide slanted strip over the middle 60 % of its height)
tones = []
for r, top in enumerate(tops):
    row = []
    for k in range(9):
        yc = top + (k + 0.5) * py
        line = []
        for j in range(idx.max() + 1):
            xc = x0 + px * j
            ys = yc + np.linspace(-0.3, 0.3, 9) * py
            vals = []
            for y in ys:
                xs = xc + (yc - y) * (LEAN / py) + np.linspace(-1.2, 1.2, 5)
                vals.extend(ndi.map_coordinates(L, [np.full_like(xs, y), xs], order=1))
            line.append(round(float(np.mean(vals)), 3))
        row.append(line)
    tones.append(row)
T = np.array(tones)
print("tone histogram (0..1 in 0.1 bins):", np.histogram(T, bins=10, range=(0, 1))[0].tolist())
json.dump({"x0": round(float(x0), 3), "px": round(float(px), 4), "tops": [round(float(t), 2) for t in tops], "py": round(py, 4),
           "lean": LEAN, "empty": empty, "tones": tones}, open(HERE / "cells.json", "w"))
if "--show" in argv:
    for r in range(3):
        for k in range(9):
            print("".join(" " if j in empty else "0123456789"[min(9, int(T[r, k, j] * 10))] for j in range(T.shape[2])))
        print()
