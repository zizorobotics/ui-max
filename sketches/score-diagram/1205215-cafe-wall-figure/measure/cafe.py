"""Measure the cafe-wall photo of arena-1205215: the frame, the tile rows (mean row profile), per row the tile edges
(where the row's column profile crosses between the black and grey tile tones), and the tones.

python sketches/score-diagram/1205215-cafe-wall-figure/measure/cafe.py
"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
SRC = os.path.join(ROOT, 'collection', 'arena', 'diagrams-of-thought', '1205215-screen-shot-2017-08-19-at-4-48-14-pm-png', 'original.png')


def crossings(p, lvl):
    out = []
    for i in range(len(p) - 1):
        a, b = p[i], p[i + 1]
        if (a - lvl) * (b - lvl) < 0:
            out.append(round(i + (a - lvl) / (a - b) + 0.5, 2))   # pixel-edge coordinates (pixel i spans [i, i+1])
    return out


def main():
    a = np.asarray(Image.open(SRC).convert('L'), np.float64)
    # the frame of the top photo: dark rows/cols around x 50..277, y 68..222
    rows = a[60:232, 50:280].mean(axis=1)
    print('top photo: row means y 60..231:', ' '.join('%d:%.0f' % (60 + i, v) for i, v in enumerate(rows)))
    cols = a[90:200, 40:290].mean(axis=0)
    print('top photo: col means x 40..289 (rows 90..199):', ' '.join('%d:%.0f' % (40 + i, v) for i, v in enumerate(cols)))
    # per tile row: the column profile over the row's middle rows, its tile edges at the black/grey midpoint
    for y0, y1 in [(82, 98), (107, 123), (132, 148), (157, 173), (182, 198)]:
        p = a[y0:y1, 50:280].mean(axis=0)
        grey = np.percentile(p, 85)
        black = np.percentile(p, 10)
        e = [round(50 + c, 2) for c in crossings(p, (grey + black) / 2)]
        print('row y %d..%d: black %.0f grey %.0f  edges:' % (y0, y1, black, grey), e)
    # the bottom photo: rows and columns of the bright bricks
    b = a[238:394, 48:280]
    print('bottom photo: dark level p25 %.0f, bright bricks p97 %.0f' % (np.percentile(b, 25), np.percentile(b, 97)))
    rows = (b > 120).mean(axis=1)
    print('bottom photo: share of bright pixels per row y 238..393:', ' '.join('%d:%.2f' % (238 + i, v) for i, v in enumerate(rows)))
    cols = (b > 120).mean(axis=0)
    print('bottom photo: share of bright pixels per col x 48..279:', ' '.join('%d:%.2f' % (48 + i, v) for i, v in enumerate(cols)))


if __name__ == '__main__':
    main()
