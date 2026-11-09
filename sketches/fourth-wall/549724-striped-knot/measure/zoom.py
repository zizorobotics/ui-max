"""2x zooms of arena-549724 (or our render): the top lobe (x 120..370, y 30..230) and the lower right (x 250..500, y 250..450).

python sketches/fourth-wall/549724-striped-knot/measure/zoom.py k [gif|renders]
"""
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    k = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    src = sys.argv[2] if len(sys.argv) > 2 else 'gif'
    f = os.path.join(HERE, 'gif', '%03d.png' % k) if src == 'gif' else os.path.join(HERE, '..', 'renders', 'frame_%03d.png' % k)
    a = np.asarray(Image.open(f).convert('L')).astype(np.float64)
    t1 = np.kron(a[30:230, 120:370], np.ones((2, 2)))
    t2 = np.kron(a[250:450, 250:500], np.ones((2, 2)))
    out = np.concatenate([t1, np.full((400, 8), 128.0), t2], axis=1)
    Image.fromarray(out.astype(np.uint8)).save(os.path.join(HERE, 'zoom_%s_%03d.png' % (src, k)))


if __name__ == '__main__':
    main()
