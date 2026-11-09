"""Per-slat measures of arena-2185654 on its grid: for every cell and frame, the ink's principal-axis angle (deg, 0 =
level, + = clockwise on screen) and the spread across the axis (px: ~4.4 for an untipped 8.9 px slat outline, ~0.6 for a
slat seen edge-on). Grid: 20 columns x 51 rows read off the column and row profiles of the frames' mean.

python sketches/line-geometry/2185654-slat-currents/measure/cells.py
"""
import os
import json
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def load(k):
    return 1.0 - np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64) / 255.0


def main():
    frames = [load(k) for k in range(100)]
    mean = np.mean(frames, axis=0)
    # grid from the mean: column gaps are where the mean column ink dips inside [20, 480]
    colp = mean[30:470].mean(axis=0)
    rowp = mean[:, 30:470].mean(axis=1)
    print('mean column profile 15..70:', [round(float(v), 2) for v in colp[15:70]])
    print('mean row profile 15..60:', [round(float(v), 2) for v in rowp[15:60]])
    # rows: peaks of the row profile (the slats' shared edges at rest), cols: peaks of the column profile
    def peaks(p, lo, hi, gap):
        out = []
        for x in range(lo, hi):
            if p[x] >= p[x - 1] and p[x] > p[x + 1] and p[x] > np.median(p[lo:hi]):
                if out and x - out[-1] < gap:
                    if p[x] > p[out[-1]]:
                        out[-1] = x
                    continue
                out.append(x)
        return out
    rpk = peaks(rowp, 2, 498, 5)
    cpk = peaks(colp, 2, 498, 8)
    print('row peaks', len(rpk), rpk[:8], '...', rpk[-4:])
    print('col peaks', len(cpk), cpk)
    json.dump({'rows': rpk, 'cols': cpk, 'rowp': [round(float(v), 4) for v in rowp], 'colp': [round(float(v), 4) for v in colp]}, open(os.path.join(HERE, 'grid.json'), 'w'))


if __name__ == '__main__':
    main()
