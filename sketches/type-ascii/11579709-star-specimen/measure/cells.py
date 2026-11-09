"""The barely whiter cell behind each letter of arena-11579709: the red channel is 3-4 levels above the ground's
there; a smoothed mask of it, its connected parts and their boxes; the ground's and the cells' colours; the star
outline's darkness.

    python sketches/type-ascii/11579709-star-specimen/measure/cells.py
Writes measure/cells.json.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/11579709-6b6426c7af846b1865d735ac23108eded5d65055/original.jpg"
A = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float64)
R, G, B = A[..., 0], A[..., 1], A[..., 2]
Rs = ndi.uniform_filter(R, 9)
ground = np.median(A[:120].reshape(-1, 3), axis=0)
print("ground (top band) RGB", ground.round(2).tolist())
mask = Rs > ground[0] + 1.8
mask = ndi.binary_opening(mask, iterations=3)
lab, n = ndi.label(mask)
boxes = []
for k, sl in enumerate(ndi.find_objects(lab)):
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    if h * w < 3000:
        continue
    inside = A[sl][lab[sl] == k + 1]
    # light pixels only (not the star lines)
    light = inside[inside.mean(1) > 240]
    boxes.append({"box": [int(sl[1].start), int(sl[0].start), int(sl[1].stop), int(sl[0].stop)],
                  "rgb": np.median(light, axis=0).round(2).tolist()})
boxes.sort(key=lambda b: (round(b["box"][1] / 150), b["box"][0]))
for b in boxes:
    print(b)
# the star lines: the darkest pixels near the detected centres' outlines
L = A @ np.array([0.2126, 0.7152, 0.0722]) / 255
dark = L[L < 0.9]
print("line pixels (luma < 0.9):", dark.size, "p5 %.3f p50 %.3f" % (np.percentile(dark, 5), np.percentile(dark, 50)))
json.dump({"ground": ground.tolist(), "boxes": boxes}, open(HERE / "cells.json", "w"), indent=1)
