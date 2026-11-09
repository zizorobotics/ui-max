"""Zooms of arena-2185654 frame k: three 100 px crops at 5x side by side, and the column / row ink profiles.

python sketches/line-geometry/2185654-slat-currents/measure/zoom.py [k]
"""
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    k = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    a = np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64)
    tiles = []
    for (x, y) in ((15, 15), (300, 250), (40, 380)):
        tiles.append(np.kron(a[y:y + 100, x:x + 100], np.ones((5, 5))))
    out = np.concatenate([tiles[0], np.full((500, 8), 128.0), tiles[1], np.full((500, 8), 128.0), tiles[2]], axis=1)
    Image.fromarray(out.astype(np.uint8)).save(os.path.join(HERE, 'zoom_%03d.png' % k))
    ink = 1 - a / 255.0
    col = ink.mean(axis=0)
    row = ink.mean(axis=1)
    print('ink mean', round(float(ink.mean()), 4))
    print('column profile (x where ink > 0.3):', [x for x in range(500) if col[x] > 0.3])
    print('row profile, first 120 rows:', [round(float(v), 2) for v in row[:120]])


if __name__ == '__main__':
    main()
