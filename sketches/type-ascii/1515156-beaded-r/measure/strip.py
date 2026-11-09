"""A strip of the same region over several gif frames, enlarged (for reading the motion by eye).

    python sketches/type-ascii/1515156-beaded-r/measure/strip.py x0 y0 x1 y1 scale 38,40,42,44 <out.png>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
GIF = HERE.parent / "gif"
a = sys.argv[1:]
x0, y0, x1, y1, s = (int(v) for v in a[:5])
frames = [int(v) for v in a[5].split(",")]
tiles = []
for i in frames:
    im = Image.open(GIF / f"{i:03d}.png").convert("RGB").crop((x0, y0, x1, y1))
    im = im.resize(((x1 - x0) * s, (y1 - y0) * s), Image.NEAREST)
    d = ImageDraw.Draw(im)
    d.text((4, 4), str(i), fill=(255, 0, 0))
    tiles.append(np.asarray(im))
    tiles.append(np.full((im.height, 4, 3), 128, dtype=np.uint8))
Image.fromarray(np.concatenate(tiles[:-1], axis=1)).save(a[6])
print(a[6])
