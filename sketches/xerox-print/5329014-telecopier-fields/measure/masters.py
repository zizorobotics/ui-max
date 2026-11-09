"""Masters for arena-5329014 from the solved dye plates (solve.py): density / 1.5 per dye, the artist's two pencil
notes taken out (a grey mark is equal density in every dye: the shared part is removed inside each box, feathered),
cleared outside the sheet, softened by a gaussian of BLUR px; writes ../master_c.png, ../master_m.png, ../master_y.png.
Run: python sketches/xerox-print/5329014-telecopier-fields/measure/masters.py [blur]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
PIECE = os.path.dirname(HERE)
SHEET = (8, 9, 1619, 2091)
# the pencil notes (the artist's name and the date, a real person's hand: not copied)
CLEAR = [(92, 2028, 305, 2080), (1135, 2033, 1508, 2089)]


def main():
    blur = float(sys.argv[1]) if len(sys.argv) > 1 else 0.6
    names = ('c', 'm', 'y')
    dens = {n: 1.0 - np.asarray(Image.open(os.path.join(HERE, 'plate_%s.png' % n)).convert('L')).astype(np.float64) / 255.0 for n in names}
    H, W = dens['c'].shape
    yy, xx = np.mgrid[0:H, 0:W]
    for (a, b, c, e) in CLEAR:
        inside = np.minimum.reduce([xx - a, c - xx, yy - b, e - yy]).astype(np.float64)
        feather = np.clip(inside / 10.0, 0, 1)
        grey = np.minimum.reduce([dens[n] for n in names])
        for n in names:
            dens[n] = np.clip(dens[n] - 1.15 * grey * feather, 0, 1)
    x0, y0, x1, y1 = SHEET
    for n in names:
        d = np.zeros_like(dens[n])
        d[y0:y1, x0:x1] = dens[n][y0:y1, x0:x1]
        img = Image.fromarray((255 * (1 - d) + 0.5).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))
        img.save(os.path.join(PIECE, 'master_%s.png' % n))
        print(n, 'mean density / 1.5: %.4f' % d.mean())
    return 0


if __name__ == '__main__':
    sys.exit(main())
