"""The reference with a labelled 50 px grid (and 10 px ticks), enlarged, to read tile corners and edges off.
    python sketches/chrome-logo/32412096-ice-board/measure/grid.py [x0 y0 x1 y1] [k] [out] [img]
"""
import sys
from PIL import Image, ImageDraw

REF = 'collection/arena/demoscene-logos/32412096-kane-png/original.png'
box = tuple(int(v) for v in sys.argv[1:5]) if len(sys.argv) > 4 else (0, 0, 704, 556)
k = int(sys.argv[5]) if len(sys.argv) > 5 else 2
name = sys.argv[6] if len(sys.argv) > 6 else 'grid.png'
src = sys.argv[7] if len(sys.argv) > 7 else REF
a = Image.open(src).convert('RGB').crop(box)
w, h = a.size
im = a.resize((w * k, h * k), Image.NEAREST)
d = ImageDraw.Draw(im)
x0, y0 = box[0], box[1]
for x in range((x0 // 10) * 10, box[2] + 1, 10):
    if x < x0:
        continue
    X = (x - x0) * k
    if x % 50 == 0:
        d.line([(X, 0), (X, h * k)], fill=(255, 0, 255), width=1)
        d.text((X + 2, 2), str(x), fill=(255, 255, 0))
    else:
        d.line([(X, 0), (X, 6)], fill=(255, 0, 255), width=1)
for y in range((y0 // 10) * 10, box[3] + 1, 10):
    if y < y0:
        continue
    Y = (y - y0) * k
    if y % 50 == 0:
        d.line([(0, Y), (w * k, Y)], fill=(0, 255, 255), width=1)
        d.text((2, Y + 2), str(y), fill=(255, 255, 0))
    else:
        d.line([(0, Y), (6, Y)], fill=(0, 255, 255), width=1)
im.save('sketches/chrome-logo/32412096-ice-board/measure/' + name)
print(name, im.size)
