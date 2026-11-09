"""Print the (blurred) colours along a line of one frame, to read a ramp off a hollow form.
python line.py <frame index> <x0> <y0> <x1> <y1> [n]
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
t, x0, y0, x1, y1 = map(int, sys.argv[1:6])
n = int(sys.argv[6]) if len(sys.argv) > 6 else 24
img = Image.open(HERE / 'gif' / ('f_%03d.png' % t)).convert('RGB').filter(ImageFilter.GaussianBlur(2))
a = np.asarray(img).astype(np.float64)
row = []
for k in range(n):
    x = x0 + (x1 - x0) * k / (n - 1)
    y = y0 + (y1 - y0) * k / (n - 1)
    c = a[int(round(y)), int(round(x))]
    row.append('(%d,%d) #%02x%02x%02x' % (x, y, *np.round(c).astype(int)))
print('\n'.join(row))
