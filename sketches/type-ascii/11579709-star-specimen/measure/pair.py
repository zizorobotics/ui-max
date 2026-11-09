"""The reference and our render side by side, one region enlarged; prints both regions' dark-pixel statistics.

    python sketches/type-ascii/11579709-star-specimen/measure/pair.py x0 y0 x1 y1 scale <out.png>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/11579709-6b6426c7af846b1865d735ac23108eded5d65055/original.jpg"
a = sys.argv[1:]
x0, y0, x1, y1, s = (int(v) for v in a[:5])
tiles = []
for p in (REF, HERE.parent / "renders" / "frame_000.png"):
    im = Image.open(p).convert("RGB")
    full = np.asarray(im, dtype=np.float64) @ np.array([0.2126, 0.7152, 0.0722]) / 255
    d = full[full < 0.9]
    print(p.name, "pixels < 0.9:", d.size, "p5 %.3f p50 %.3f mean darkness %.5f" % (np.percentile(d, 5), np.percentile(d, 50), float((0.976 - full).clip(0).mean())))
    im = im.crop((x0, y0, x1, y1)).resize(((x1 - x0) * s, (y1 - y0) * s), Image.NEAREST)
    tiles.append(np.asarray(im))
    tiles.append(np.full((im.height, 6, 3), (255, 0, 0), dtype=np.uint8))
Image.fromarray(np.concatenate(tiles[:-1], axis=1)).save(a[5])
print(a[5])
