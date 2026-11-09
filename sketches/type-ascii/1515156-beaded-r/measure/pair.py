"""The gif's frame and our render of it side by side, one region enlarged.

    python sketches/type-ascii/1515156-beaded-r/measure/pair.py <frame> x0 y0 x1 y1 scale <out.png>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
a = sys.argv[1:]
i = int(a[0])
x0, y0, x1, y1, s = (int(v) for v in a[1:6])
tiles = []
for p in (HERE.parent / "gif" / f"{i:03d}.png", HERE.parent / "renders" / f"frame_{i:03d}.png"):
    im = Image.open(p).convert("RGB").crop((x0, y0, x1, y1)).resize(((x1 - x0) * s, (y1 - y0) * s), Image.NEAREST)
    tiles.append(np.asarray(im))
    tiles.append(np.full((im.height, 6, 3), (255, 0, 0), dtype=np.uint8))
Image.fromarray(np.concatenate(tiles[:-1], axis=1)).save(a[6])
print(a[6])
