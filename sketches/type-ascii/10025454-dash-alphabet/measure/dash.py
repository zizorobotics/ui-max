"""The mean bright dash and the mean dim dash of arena-10025454, folded over every cell of that tone.

    python sketches/type-ascii/10025454-dash-alphabet/measure/dash.py [--py 22.17] [--tops 47.6,259.9,471.0]
Prints each mean dash's peak, its half-maximum width per row (with the row's centre: the lean), its height; saves
measure/dash-mean.png (bright | dim, enlarged).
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
C = json.load(open(HERE / "cells.json"))
PY = float(argv[argv.index("--py") + 1]) if "--py" in argv else 22.17
TOPS = [float(v) for v in argv[argv.index("--tops") + 1].split(",")] if "--tops" in argv else [47.6, 259.9, 471.0]
x0, px = C["x0"], C["px"]
T = np.array(C["tones"])
gy, gx = np.mgrid[-14:14.01:0.5, -10:10.01:0.5]
out = []
for name, lo, hi in (("bright", 0.7, 1.1), ("dim", 0.08, 0.22)):
    acc = np.zeros(gx.shape)
    n = 0
    for r in range(3):
        for k in range(9):
            for j in range(T.shape[2]):
                if j in C["empty"] or not (lo <= T[r, k, j] < hi):
                    continue
                # skip dashes whose neighbours are not of the same tone (clean folds)
                cx, cy = x0 + px * j, TOPS[r] + (k + 0.5) * PY
                acc += ndi.map_coordinates(L, [cy + gy, cx + gx], order=1)
                n += 1
    m = acc / n
    out.append(m)
    peak = m.max()
    base = np.percentile(m, 5)
    half = base + 0.5 * (peak - base)
    print(f"{name}: {n} dashes, peak {peak:.3f}, floor {base:.3f}")
    rows = []
    for yi in range(0, gy.shape[0], 4):
        row = m[yi]
        on = np.nonzero(row >= half)[0]
        if len(on):
            w = (on[-1] - on[0] + 1) * 0.5
            c = gx[yi, on].mean()
            rows.append((gy[yi, 0], w, c))
    for y, w, c in rows:
        print(f"   y {y:+6.1f}: width {w:4.1f}  centre {c:+5.2f}")
    # the ridge: per y, the brightness-weighted x of the centre dash (within +-4 px of the line through the centre)
    ridge = []
    for yi in range(gy.shape[0]):
        y = gy[yi, 0]
        guess = -y * 0.3
        sel = np.abs(gx[yi] - guess) <= 4
        wts = np.clip(m[yi, sel] - base, 0, None)
        if wts.sum() > 0:
            ridge.append((y, float((gx[yi, sel] * wts).sum() / wts.sum())))
    R = np.array([r for r in ridge if abs(r[0]) <= 8])
    slope = np.polyfit(R[:, 0], R[:, 1], 1)[0]
    print(f"   ridge slope dx/dy {slope:.4f} (lean over 19.5 px: {-slope * 19.5:.2f} px; {np.degrees(np.arctan(-slope)):.1f} deg from vertical)")
    col = m[:, np.argmin(np.abs(gx[0]))]
    on = np.nonzero(m.max(1) >= half)[0]
    print(f"   height at half max: {(on[-1] - on[0] + 1) * 0.5:.1f} px (y {gy[on[0], 0]:+.1f} .. {gy[on[-1], 0]:+.1f})")
img = np.concatenate([out[0] / out[0].max(), np.ones((out[0].shape[0], 2)), out[1] / out[1].max()], axis=1)
Image.fromarray((255 * img.clip(0, 1)).astype(np.uint8)).resize((img.shape[1] * 6, img.shape[0] * 6), Image.NEAREST).save(HERE / "dash-mean.png")
