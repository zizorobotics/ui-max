"""Per strip: the vertical shift that best aligns our render's darkness profile with the reference's (0 = the slide is
right), and the mean darkness of both. Run: python sketches/xerox-print/5339068-sliced-caps/measure/check.py
"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PIECE = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(PIECE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '5339068-edward-meneeley-untitled-1966-from-the-p', 'original.jpg')
CUTS = [36, 115, 210, 228, 255, 282, 311, 351, 405, 569, 605, 750, 807, 845, 939, 975, 1045, 1152]


def smooth(v, k):
    return np.convolve(v, np.ones(k) / k, mode='same')


def main():
    ref = 1.0 - np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)[:, :, 1] / 255.0
    ours = 1.0 - np.asarray(Image.open(os.path.join(PIECE, 'renders', 'frame_000.png')).convert('RGB')).astype(np.float64)[:, :, 1] / 255.0
    H = ref.shape[0]
    edges = [0] + CUTS + [ref.shape[1]]
    out = []
    for k in range(len(edges) - 1):
        a, b = edges[k], edges[k + 1]
        pr = smooth(ref[:, a:b].mean(axis=1), 9)
        po = smooth(ours[:, a:b].mean(axis=1), 9)
        pr, po = pr - pr.mean(), po - po.mean()
        best, bs = -1e9, 0
        for s in range(-125, 126):
            if s >= 0:
                c = float(np.dot(po[s:], pr[:H - s])) / (H - s)
            else:
                c = float(np.dot(po[:H + s], pr[-s:])) / (H + s)
            if c > best:
                best, bs = c, s
        c0 = float(np.dot(po, pr)) / H
        out.append(bs)
        print('strip %2d x %4d-%4d: best shift %+4d (corr %.4f, at 0 %.4f) | dark ref %.3f ours %.3f' % (k, a, b, bs, best, c0, ref[:, a:b].mean(), ours[:, a:b].mean()))
    print('shifts', out)


if __name__ == '__main__':
    main()
