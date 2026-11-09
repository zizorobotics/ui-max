"""The reference frame and our render side by side, one region enlarged; prints both regions' mean luma.

    python sketches/type-ascii/10025454-dash-alphabet/measure/pair.py x0 y0 x1 y1 scale <out.png>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/10025454-de-la-lorraine-lastique/preview.jpg"
a = sys.argv[1:]
x0, y0, x1, y1, s = (int(v) for v in a[:5])
tiles = []
for p in (REF, HERE.parent / "renders" / "frame_000.png"):
    im = Image.open(p).convert("RGB").crop((x0, y0, x1, y1))
    arr = np.asarray(im, dtype=np.float64) / 255
    print(p.name, "mean", round(float(arr.mean()), 4), "p99", round(float(np.percentile(arr, 99)), 3))
    im = im.resize(((x1 - x0) * s, (y1 - y0) * s), Image.NEAREST)
    tiles.append(np.asarray(im))
    tiles.append(np.full((im.height, 6, 3), (255, 0, 0), dtype=np.uint8))
Image.fromarray(np.concatenate(tiles[:-1], axis=1)).save(a[5])
print(a[5])
