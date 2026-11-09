"""Which ordered screen the gif's cells follow, and how its enlargement blends the cell edges.

Screen: for each of the 8 x 8 Bayer matrix's 8 symmetries and 64 offsets, counts the neighbour pairs (within 2 cells)
where the cell with the clearly higher threshold is lit (paper) and the clearly lower one is not: a screen lights its
lowest thresholds first, so the right matrix has the fewest such pairs (a gentle tone gradient explains few).
Edges: per document column and row, the share of pixels between paper and ink, against where the art grid's
boundaries fall (600 / 77 px per cell, origin 0), and the blend value against the boundary's fractional position.

  python sketches/dither-1bit/14871647-bayer-torus/screen.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
cells = np.load(HERE / "cells.npy")
lit = 1 - cells.astype(np.int8)
T, NY, NX = cells.shape


def bayer8():
    b = np.array([[0, 2], [3, 1]])
    m = b
    for _ in range(2):
        m = np.block([[4 * m + b[0, 0], 4 * m + b[0, 1]], [4 * m + b[1, 0], 4 * m + b[1, 1]]])
    return m


B = bayer8()
syms = {"id": B, "T": B.T, "fx": B[:, ::-1], "fy": B[::-1, :], "r180": B[::-1, ::-1], "Tfx": B.T[:, ::-1], "Tfy": B.T[::-1, :], "Tr180": B.T[::-1, ::-1]}
shifts = [(dy, dx) for dy in range(-2, 3) for dx in range(-2, 3) if (dy, dx) > (0, 0)]
res = []
for name, M in syms.items():
    for oy in range(8):
        for ox in range(8):
            th = np.tile(np.roll(np.roll(M, -oy, 0), -ox, 1), (NY // 8 + 1, NX // 8 + 1))[:NY, :NX].astype(np.int16)
            bad = 0
            for dy, dx in shifts:
                a = th[max(0, -dy):NY - max(0, dy), max(0, -dx):NX - max(0, dx)]
                b = th[max(0, dy):, max(0, dx):][:a.shape[0], :a.shape[1]]
                la = lit[:, max(0, -dy):NY - max(0, dy), max(0, -dx):NX - max(0, dx)]
                lb = lit[:, max(0, dy):, max(0, dx):][:, :a.shape[0], :a.shape[1]]
                # b clearly higher and lit, a lower and dark; and the mirror case
                bad += int(((b - a >= 16) & (lb == 1) & (la == 0)).sum() + ((a - b >= 16) & (la == 1) & (lb == 0)).sum())
            res.append((bad, name, ox, oy))
res.sort()
print("screen fits (violations, symmetry, offset x, y):")
for r in res[:8]:
    print("  %7d %s %d %d" % r)
best = res[0]
M = syms[best[1]]
th = np.roll(np.roll(M, -best[3], 0), -best[2], 1)
print("threshold of cells (x mod 8, y mod 8), rows y 0..7:")
for row in th:
    print("   " + " ".join("%2d" % v for v in row))

# the edges: blend share per column against the boundary's fractional position
g = np.stack([np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64) for k in range(0, T, 3)])
paper = np.median(g[g > 100])
v = g / paper
blend = (v > 0.06) & (v < 0.94)
pitch = 600 / 77
colshare = blend.mean(axis=(0, 1))
rowshare = blend.mean(axis=(0, 2))
bx = np.arange(1, 77) * pitch
print("boundaries in x: position, fraction, blend share of the pixel straddling it (and its right neighbour)")
rows = []
for b in bx[:14]:
    k = int(np.floor(b))
    rows.append((b, b - k, colshare[k], colshare[min(599, k + 1)]))
    print("  %7.2f  %.2f  %.4f  %.4f" % rows[-1])
print("blend share overall %.4f; columns with blends > 1%%: %d of 600" % (blend.mean(), int((colshare > 0.01).sum())))
# the blend values at straddled boundaries, by fraction: ink cell on the left, paper on the right
vals = {}
for b in bx:
    k = int(np.floor(b))
    fr = round(b - k, 2)
    left = v[:, :, k - 1]
    right = v[:, :, k + 1] if k + 1 < 600 else v[:, :, k]
    mid = v[:, :, k]
    m = (left < 0.06) & (right > 0.94)
    if m.sum() > 20:
        vals.setdefault(fr, []).append(float(np.median(mid[m])))
print("ink left / paper right: fraction of the boundary inside the straddled pixel -> median value of that pixel")
for fr in sorted(vals):
    print("  %.2f  %.3f  (%d boundaries)" % (fr, np.median(vals[fr]), len(vals[fr])))
json.dump({"screen": {"sym": best[1], "offset": [best[2], best[3]], "violations": best[0], "matrix": th.tolist()}},
          open(HERE / "screen.json", "w"), indent=1)
print("-> screen.json")
