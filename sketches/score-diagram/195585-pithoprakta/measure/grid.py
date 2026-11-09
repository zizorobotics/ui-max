"""The graph paper's rules: darkness projected on x and y, its peaks and their pitch (paper-ink-2).
python grid.py <image> [x0 y0 x1 y1]   (the window to project; default the drawing below the caption)"""
import sys
import numpy as np
from PIL import Image

g = np.asarray(Image.open(sys.argv[1]).convert('L')).astype(np.float64)
x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6]) if len(sys.argv) > 5 else (0, 40, g.shape[1], g.shape[0])
d = np.clip(255 - g[y0:y1, x0:x1], 0, None) / 255.0


def peaks(p, off, name):
    m = np.median(p)
    s = p - m
    idx = [i for i in range(1, len(p) - 1) if s[i] > s[i - 1] and s[i] >= s[i + 1] and s[i] > 0.06 * len(p) / 10]
    strong = [i for i in idx if s[i] > np.percentile(s, 97)]
    print(name, 'median', round(m, 2), 'strong peaks at', [i + off for i in strong])
    if len(strong) > 2:
        dif = np.diff(strong)
        print('   gaps', list(dif))


peaks(d.sum(axis=0), x0, 'x (vertical rules)')
peaks(d.sum(axis=1), y0, 'y (horizontal rules)')
