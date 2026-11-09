"""The wash's texture in arena-1240484 (or in our render): the picture minus its smooth light (a wide box blur),
stretched to +-k levels, plus the spectrum of the residual along x and y (streak spacing, anisotropy).
Run: python sketches/xerox-print/1240484-gratitude/measure/residual.py [image] [out.png]
"""
import os
import sys
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'analogue-glitch',
                   '1240484-gratitude-agnes-martin-2001-jpg', 'original.jpg')
src = sys.argv[1] if len(sys.argv) > 1 else REF
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, 'residual_ref.png')
im = Image.open(src).convert('RGB')
g = np.asarray(im).astype(np.float64).mean(axis=2)
def box1(a, r, axis):
    # a box mean of half-width r along one axis, edges clamped
    pad = [(0, 0), (0, 0)]
    pad[axis] = (r + 1, r)
    p = np.pad(a, pad, mode='edge')
    c = np.cumsum(p, axis=axis)
    n = a.shape[axis]
    if axis == 0:
        return (c[2 * r + 1:2 * r + 1 + n, :] - c[0:n, :]) / (2 * r + 1)
    return (c[:, 2 * r + 1:2 * r + 1 + n] - c[:, 0:n]) / (2 * r + 1)


smooth = box1(box1(g, 12, 0), 12, 1)
res = g - smooth
k = 6.0
vis = np.clip(128 + res * (127 / k), 0, 255).astype(np.uint8)
Image.fromarray(vis).resize((800, 800), Image.NEAREST).save(out)


def stats(name, y0, y1, x0, x1):
    r = res[y0:y1, x0:x1]
    # anisotropy: mean squared difference along x vs along y (streaks along y differ little along y)
    dx = np.mean((r[:, 1:] - r[:, :-1]) ** 2)
    dy = np.mean((r[1:, :] - r[:-1, :]) ** 2)
    # correlation length along y and along x (lag where autocorr falls under 0.5)
    def corr_len(a, axis):
        a = a - a.mean()
        n = a.shape[axis]
        v = np.mean(a * a)
        for lag in range(1, min(40, n - 1)):
            if axis == 0:
                c = np.mean(a[lag:, :] * a[:-lag, :]) / v
            else:
                c = np.mean(a[:, lag:] * a[:, :-lag]) / v
            if c < 0.5:
                return lag
        return 40
    print(f'{name}: residual std {r.std():.2f}  dx2 {dx:.2f}  dy2 {dy:.2f}  ratio dx/dy {dx / max(dy, 1e-9):.2f}  '
          f'corr len y {corr_len(r, 0)}  x {corr_len(r, 1)}')


stats('upper field', 30, 170, 30, 370)
stats('lower field', 225, 370, 30, 370)
stats('top cream', 6, 14, 30, 370)
stats('bottom cream', 382, 391, 30, 370)
