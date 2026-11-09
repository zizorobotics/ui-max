"""The black levels of arena-10025454's frame: between the dashes inside the letter cells, in the gutters, outside.

    python sketches/type-ascii/10025454-dash-alphabet/measure/levels.py
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/10025454-de-la-lorraine-lastique/preview.jpg"
L = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float64) @ np.array([0.2126, 0.7152, 0.0722]) / 255.0
C = json.load(open(HERE / "cells.json"))
x0, px, py = C["x0"], C["px"], 22.17
tops = [47.6, 259.9, 471.0]
inside = np.zeros(L.shape, bool)
for r, top in enumerate(tops):
    for c in range(8):
        if r == 0 and c < 3:
            continue   # the forming A, B, C
        xa, xb = x0 + 12 * c * px - px / 2, x0 + (12 * c + 10) * px + px / 2
        inside[int(top + 2):int(top + 9 * py - 2), int(xa + 2):int(xb - 2)] = True
gut = np.zeros(L.shape, bool)
for c in range(1, 8):
    xg = x0 + (12 * c - 1) * px
    for top in tops:
        gut[int(top + 4):int(top + 9 * py - 4), int(xg - 2):int(xg + 3)] = True
outside = np.zeros(L.shape, bool)
outside[5:35, 100:860] = True
for name, m in (("inside the cells", inside), ("column gutters", gut), ("outside", outside)):
    v = L[m]
    print(f"{name}: p5 {np.percentile(v, 5):.4f}  p20 {np.percentile(v, 20):.4f}  median {np.median(v):.4f}  mean {v.mean():.4f}")
