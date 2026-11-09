"""Row darkness profile in a window (paper-ink-2). python rows.py <image> x0 y0 x1 y1"""
import sys
import numpy as np
from PIL import Image

g = np.asarray(Image.open(sys.argv[1]).convert('L')).astype(np.float64)
x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6])
d = np.clip(255 - g[y0:y1, x0:x1], 0, None).sum(axis=1) / 255.0
for i, v in enumerate(d):
    print(f'{y0 + i:4d} {v:7.1f} ' + '#' * int(v / 2))
