"""Lay our calibration render (faces coloured by direction) over the brightened reference, with a grid.

usage: python overlay.py <reference.png> <ours.png> <out.png> [alpha]
"""
import sys
from PIL import Image, ImageDraw, ImageEnhance, ImageChops

ref, ours, out = sys.argv[1:4]
alpha = float(sys.argv[4]) if len(sys.argv) > 4 else 0.45
a = ImageEnhance.Brightness(Image.open(ref).convert('RGB')).enhance(2.4)
b = Image.open(ours).convert('RGB').resize(a.size)
# our object only: black background stays transparent (screen blend keeps the reference readable underneath)
im = Image.blend(a, ImageChops.screen(a, b), alpha * 2 if alpha < 0.5 else 1.0)
d = ImageDraw.Draw(im)
for x in range(0, im.width, 200):
    d.line([(x, 0), (x, im.height)], fill=(0, 120, 0), width=1); d.text((x + 2, 2), str(x), fill=(0, 255, 0))
for y in range(0, im.height, 200):
    d.line([(0, y), (im.width, y)], fill=(0, 120, 0), width=1); d.text((2, y + 2), str(y), fill=(0, 255, 0))
im.save(out)
