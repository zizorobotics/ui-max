# Band intervals per frame: the row profile (mean luma over x in [x0, x1]) smoothed over 7 rows, thresholded; prints
# (top, bottom) of every lit interval for each listed frame, and the screen's lit extent from the time-mean image.
# usage: python bands.py <x0> <x1> <thresh> <step> [ref|cap]
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
x0, x1 = int(sys.argv[1]), int(sys.argv[2])
th = float(sys.argv[3])
step = int(sys.argv[4])
which = sys.argv[5] if len(sys.argv) > 5 else 'ref'
N = 90


def path(f):
    return f'{here}/../ref/f{f:02d}.png' if which == 'ref' else f'{here}/../renders/frame_{f:03d}.png'


W = np.array([0.2126, 0.7152, 0.0722])
mean = None
for f in range(N):
    a = np.asarray(Image.open(path(f)).convert('RGB')).astype(float) / 255.0
    L = a @ W
    mean = L if mean is None else mean + L
    if f % step:
        continue
    prof = L[:, x0:x1].mean(axis=1)
    k = np.ones(7) / 7
    prof = np.convolve(prof, k, mode='same')
    lit = prof > th
    iv, start = [], None
    for y, v in enumerate(lit):
        if v and start is None:
            start = y
        if not v and start is not None:
            if y - start > 3:
                iv.append((start, y - 1))
            start = None
    if start is not None:
        iv.append((start, len(lit) - 1))
    print(f'f{f:02d}', ' '.join(f'{a}-{b}' for a, b in iv))
mean /= N
cols = mean.mean(axis=0)
rows = mean.mean(axis=1)
print('mean luma', round(float(mean.mean()), 4))
print('lit x extent (col mean > 0.08):', [i for i, v in enumerate(cols) if v > 0.08][:1], [i for i, v in enumerate(cols) if v > 0.08][-1:])
print('lit y extent (row mean > 0.08):', [i for i, v in enumerate(rows) if v > 0.08][:1], [i for i, v in enumerate(rows) if v > 0.08][-1:])
