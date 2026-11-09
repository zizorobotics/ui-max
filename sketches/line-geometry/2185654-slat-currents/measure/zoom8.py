"""An 8x zoom of one region of a frame (default: frame 0, x 30..110, y 50..110), with a 1 px grid every 5 px.

python sketches/line-geometry/2185654-slat-currents/measure/zoom8.py k x0 y0 [src]
src: gif (default) or renders
"""
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    k = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    x0 = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    y0 = int(sys.argv[3]) if len(sys.argv) > 3 else 50
    src = sys.argv[4] if len(sys.argv) > 4 else 'gif'
    if src == 'gif':
        f = os.path.join(HERE, 'gif', '%03d.png' % k)
    else:
        f = os.path.join(HERE, '..', 'renders', 'frame_%03d.png' % k)
    a = np.asarray(Image.open(f).convert('L')).astype(np.float64)
    c = a[y0:y0 + 60, x0:x0 + 80]
    z = np.kron(c, np.ones((8, 8)))
    for i in range(0, z.shape[1], 40):
        z[:, i] = np.minimum(z[:, i], 200)
    for j in range(0, z.shape[0], 40):
        z[j, :] = np.minimum(z[j, :], 200)
    Image.fromarray(z.astype(np.uint8)).save(os.path.join(HERE, 'z8_%s_%03d_%d_%d.png' % (src, k, x0, y0)))


if __name__ == '__main__':
    main()
