"""Crop a region of an image and enlarge it with nearest-neighbour pixels (for reading by eye).

    python sketches/type-ascii/1515156-beaded-r/measure/zoom.py <image> x0 y0 x1 y1 scale <out.png> [--grid 32 16]
"""
import sys
from PIL import Image, ImageDraw

a = sys.argv[1:]
src, x0, y0, x1, y1, s, out = a[0], int(a[1]), int(a[2]), int(a[3]), int(a[4]), int(a[5]), a[6]
im = Image.open(src).convert("RGB").crop((x0, y0, x1, y1))
im = im.resize(((x1 - x0) * s, (y1 - y0) * s), Image.NEAREST)
if "--grid" in a:
    i = a.index("--grid")
    pitch, phase = float(a[i + 1]), float(a[i + 2])
    d = ImageDraw.Draw(im)
    k = 0
    while True:
        gx = phase + pitch * k
        if gx > x1:
            break
        if gx >= x0:
            d.line([((gx - x0) * s, 0), ((gx - x0) * s, im.height)], fill=(255, 0, 0))
        k += 1
    k = 0
    while True:
        gy = phase + pitch * k
        if gy > y1:
            break
        if gy >= y0:
            d.line([(0, (gy - y0) * s), (im.width, (gy - y0) * s)], fill=(255, 0, 0))
        k += 1
im.save(out)
print(out, im.size)
