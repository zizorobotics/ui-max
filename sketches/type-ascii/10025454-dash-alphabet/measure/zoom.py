"""Crop a region of an image and enlarge it with nearest-neighbour pixels (for reading by eye).

    python sketches/type-ascii/10025454-dash-alphabet/measure/zoom.py <image> x0 y0 x1 y1 scale <out.png>
"""
import sys
from PIL import Image

a = sys.argv[1:]
src, x0, y0, x1, y1, s, out = a[0], int(a[1]), int(a[2]), int(a[3]), int(a[4]), int(a[5]), a[6]
im = Image.open(src).convert("RGB").crop((x0, y0, x1, y1))
im = im.resize(((x1 - x0) * s, (y1 - y0) * s), Image.NEAREST)
im.save(out)
print(out, im.size)
