"""The white title's ink box: pixels whose every channel is above a level, in a search box. python measure/title.py <image> x0 y0 x1 y1 [level]"""
import sys
import numpy as np
from PIL import Image

img = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float64)
x0, y0, x1, y1 = [int(v) for v in sys.argv[2:6]]
lv = float(sys.argv[6]) if len(sys.argv) > 6 else 250
sub = img[y0:y1, x0:x1]
m = sub.min(-1) > lv
ys, xs = np.where(m)
print('ink px', m.sum(), 'box', x0 + xs.min(), y0 + ys.min(), x0 + xs.max() + 1, y0 + ys.max() + 1)
cols = np.where(m.any(0))[0]
gaps = np.where(np.diff(cols) > 3)[0]
starts = [cols[0]] + [cols[g + 1] for g in gaps]
ends = [cols[g] for g in gaps] + [cols[-1]]
print('word/letter runs (x):', [(int(x0 + s), int(x0 + e + 1)) for s, e in zip(starts, ends)])
rows = m.sum(1)
print('rows with ink:', [(int(y0 + i), int(r)) for i, r in enumerate(rows) if r])
