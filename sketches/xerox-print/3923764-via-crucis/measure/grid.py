"""The reference (or a crop of it) with a labelled grid every `step` px in reference coordinates, to read positions by eye.
Run: python sketches/xerox-print/3923764-via-crucis/measure/grid.py x0 y0 x1 y1 step scale out.png [image]
"""
import os
import sys
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '3923764-maria-lai-via-crucis-di-ulassai-1981', 'original.png')
x0, y0, x1, y1, step = (int(v) for v in sys.argv[1:6])
scale = float(sys.argv[6])
out = sys.argv[7]
src = sys.argv[8] if len(sys.argv) > 8 else REF
im = Image.open(src).convert('RGB').crop((x0, y0, x1, y1))
im = im.resize((int((x1 - x0) * scale), int((y1 - y0) * scale)), Image.LANCZOS)
d = ImageDraw.Draw(im)
for x in range((x0 // step + 1) * step, x1, step):
    X = (x - x0) * scale
    d.line([(X, 0), (X, im.height)], fill=(255, 0, 0), width=1)
    d.text((X + 2, 2), str(x), fill=(255, 0, 0))
for y in range((y0 // step + 1) * step, y1, step):
    Y = (y - y0) * scale
    d.line([(0, Y), (im.width, Y)], fill=(0, 160, 255), width=1)
    d.text((2, Y + 2), str(y), fill=(0, 160, 255))
im.save(os.path.join(HERE, out))
