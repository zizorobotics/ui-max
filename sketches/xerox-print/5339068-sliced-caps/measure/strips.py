"""Geometry of arena-5339068 (Meneeley 1966): the vertical cuts, the disc lattice's pitch and each strip's slide.

Only geometry is taken (where the cuts are, how far each strip slid, the lattice's pitch and the discs' size): the caps
themselves are products with brand embossing, so they are never copied; the piece draws stand-in caps.
- cuts: columns where neighbouring columns stop agreeing (mean |dI/dx| over the height, smoothed) peak
- paper and toner colours: medians of the light and dark pixels
- pitch: autocorrelation of the darkness profile down a wide strip
- slides: for every strip, the shift (mod the pitch) that best aligns its darkness profile with the first full strip's
Run: python sketches/xerox-print/5339068-sliced-caps/measure/strips.py [cuts...]
"""
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '5339068-edward-meneeley-untitled-1966-from-the-p', 'original.jpg')


def smooth(v, k):
    w = np.ones(k) / k
    return np.convolve(v, w, mode='same')


def main():
    im = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64) / 255.0
    H, W, _ = im.shape
    g = im[:, :, 1]                      # green channel: paper bright, toner dark
    dark = 1.0 - g
    lum = im @ np.array([0.2126, 0.7152, 0.0722])
    paper = np.median(im[lum > np.percentile(lum, 60)].reshape(-1, 3), axis=0)
    ink = np.median(im[lum < np.percentile(lum, 8)].reshape(-1, 3), axis=0)
    hx = lambda c: '#%02x%02x%02x' % tuple(int(round(v * 255)) for v in c)
    print('paper', hx(paper), ' toner', hx(ink), ' ink share (g < 0.35): %.3f' % (g < 0.35).mean())
    # cuts: disagreement between neighbouring columns
    dx = np.abs(np.diff(dark, axis=1)).mean(axis=0)
    base = smooth(dx, 31)
    peak = dx - base
    order = np.argsort(-peak)
    cuts = []
    for x in order:
        if all(abs(x - c) > 25 for c in cuts):
            cuts.append(int(x))
        if len(cuts) >= 16:
            break
    print('cut candidates (x, strength):', sorted((c, round(float(peak[c]), 4)) for c in cuts))
    if len(sys.argv) > 1:
        cuts = [int(v) for v in sys.argv[1:]]
    edges = [0] + sorted(cuts) + [W]
    # row pitch from a wide strip's profile
    widths = [(edges[k + 1] - edges[k], k) for k in range(len(edges) - 1)]
    kw = max(widths)[1]
    prof = lambda a, b: smooth(dark[:, a:b].mean(axis=1), 9)
    p0 = prof(edges[kw], edges[kw + 1])
    p0c = p0 - p0.mean()
    ac = np.correlate(p0c, p0c, mode='full')[H - 1:]
    lag = int(np.argmax(ac[150:400]) + 150)
    print('widest strip', kw, (edges[kw], edges[kw + 1]), ' row pitch (autocorrelation) %d px' % lag)
    # slides: shift of each strip's profile against the widest strip, within one pitch
    for k in range(len(edges) - 1):
        a, b = edges[k], edges[k + 1]
        p = prof(a, b) - prof(a, b).mean()
        best, bs = -1e9, 0
        for s in range(-lag // 2, lag // 2 + 1):
            if s >= 0:
                c = float(np.dot(p[s:], p0c[:H - s])) / (H - s)
            else:
                c = float(np.dot(p[:H + s], p0c[-s:])) / (H + s)
            if c > best:
                best, bs = c, s
        # first dark peak (disc row) position in this strip
        print('strip %2d x %4d-%4d (w %3d): slide %+4d px vs strip %d (corr %.4f), mean dark %.3f' % (k, a, b, b - a, bs, kw, best, dark[:, a:b].mean()))
    # disc size: darkness profile across one full disc (strip kw), horizontal
    rows = p0
    pk = int(np.argmax(rows[:lag + 50]))
    print('a disc row centre near y', pk)


if __name__ == '__main__':
    main()
