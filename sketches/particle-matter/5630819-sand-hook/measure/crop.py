"""Crop and enlarge a region of an image: python crop.py <img> <out.png> <x0> <y0> <x1> <y1> <scale>"""
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = (int(v) for v in sys.argv[3:7])
scale = float(sys.argv[7])
im = Image.open(src).convert('RGB').crop((x0, y0, x1, y1))
im = im.resize((int((x1 - x0) * scale), int((y1 - y0) * scale)), Image.NEAREST)
im.save(out)
print('ok', im.size)
