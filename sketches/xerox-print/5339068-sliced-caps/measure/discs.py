"""Disc centres of arena-5339068 by template matching (geometry only): the darkness map correlated with a ring of the
caps' size (FFT), peaks kept 120 px apart. Prints the peaks, the lattice it implies (x columns, row pitch) and, for every
strip between the cuts, its slide: the median of (centre y - lattice row y) over the peaks inside it.
Run: python sketches/xerox-print/5339068-sliced-caps/measure/discs.py
"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '5339068-edward-meneeley-untitled-1966-from-the-p', 'original.jpg')
CUTS = [36, 115, 210, 228, 255, 282, 311, 351, 405, 569, 605, 750, 807, 845, 939, 975, 1045, 1152]
PY = 249


def main():
    im = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64) / 255.0
    H, W, _ = im.shape
    dark = 1.0 - im[:, :, 1]
    best = None
    for R in (84, 88, 92, 96):
        yy, xx = np.mgrid[-110:111, -110:111]
        rr = np.hypot(xx, yy)
        t = ((rr > R - 18) & (rr < R + 2)).astype(np.float64)
        t -= t.mean()
        F = np.fft.rfft2(dark - dark.mean(), s=(H + 221, W + 221))
        T = np.fft.rfft2(t[::-1, ::-1], s=(H + 221, W + 221))
        c = np.fft.irfft2(F * T, s=(H + 221, W + 221))[110:110 + H, 110:110 + W]
        score = float(np.sort(c.ravel())[-200:].mean())
        print('ring radius %d: top score %.1f' % (R, score))
        if best is None or score > best[0]:
            best = (score, R, c)
    _, R, c = best
    print('best radius', R)
    peaks = []
    cc = c.copy()
    thr = np.percentile(c, 99.0)
    for _ in range(80):
        i = int(np.argmax(cc))
        y, x = divmod(i, W)
        if cc[y, x] < thr:
            break
        peaks.append((x, y, float(c[y, x])))
        cc[max(0, y - 120):y + 120, max(0, x - 120):x + 120] = -1e18
    peaks.sort(key=lambda p: (p[0], p[1]))
    print('peaks (x, y):', [(p[0], p[1]) for p in peaks])
    xs = np.array([p[0] for p in peaks])
    # columns: cluster x
    print('x histogram (40 px bins):', np.histogram(xs, bins=np.arange(0, W + 40, 40))[0].tolist())
    edges = [0] + CUTS + [W]
    for k in range(len(edges) - 1):
        a, b = edges[k], edges[k + 1]
        ys = [p[1] for p in peaks if a - 60 <= p[0] < b + 60]
        ph = [((y - 150) % PY) for y in ys]
        ph = [v if v < PY / 2 else v - PY for v in ph]
        print('strip %2d x %4d-%4d: %d peaks, phase vs y=150: %s -> median %s' % (k, a, b, len(ys), ph, (int(np.median(ph)) if ph else None)))


if __name__ == '__main__':
    main()
