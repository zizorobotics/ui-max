"""Measure the paste-up's edges on arena-4083612 and save crops of the logo box, the side credit and the arrow.

python sketches/zine-flyer/4083612-chromance-letter/measure/layout.py
"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'demoscene-papers', '4083612-mr-wax-to-rough-19940908-p1-jpg', 'original.jpg')


def runs(mask, minlen=1):
    out, start = [], None
    for i, v in enumerate(list(mask) + [False]):
        if v and start is None:
            start = i
        if not v and start is not None:
            if i - start >= minlen:
                out.append((start, i - 1))
            start = None
    return out


def main():
    im = Image.open(REF).convert('RGB')
    g = np.asarray(im.convert('L'), dtype=np.float32) / 255.0
    h, w = g.shape
    # face block: right edge (columns 600-1000 over rows 20-370), bottom edge (rows 440-600 over cols 20-860)
    c = g[20:370, :].mean(axis=0)
    print('face/logo columns 870-910:', [(x, round(float(c[x]), 2)) for x in range(870, 910)])
    r = g[:, 20:860].mean(axis=1)
    print('face bottom rows 480-560 (cols 20-860):', [(y, round(float(r[y]), 2)) for y in range(480, 560, 2)])
    # logo box border rows near its bottom (cols 950-1700)
    r2 = g[:, 950:1700].mean(axis=1)
    print('logo bottom rows 360-400:', [(y, round(float(r2[y]), 2)) for y in range(360, 400)])
    # logo box right edge (rows 50-300)
    c2 = g[50:300, :].mean(axis=0)
    print('logo right cols 1720-1755:', [(x, round(float(c2[x]), 2)) for x in range(1720, 1755)])
    # ear block: left border column and top border row
    c3 = g[1750:2400, :].mean(axis=0)
    print('ear left cols 740-770:', [(x, round(float(c3[x]), 2)) for x in range(740, 770)])
    r3 = g[:, 800:1700].mean(axis=1)
    print('ear top rows 1660-1740 (cols 800-1700):', [(y, round(float(r3[y]), 2)) for y in range(1660, 1740)])
    # rules
    rr = g.mean(axis=1)
    print('rule rows:', runs(rr < 0.5, 1))
    # side credit box (x 1690-1755, y 1300-1610)
    c4 = g[1350:1600, :].mean(axis=0)
    print('credit cols 1690-1755:', [(x, round(float(c4[x]), 2)) for x in range(1690, 1755)])
    r4 = g[:, 1715:1750].mean(axis=1)
    print('credit rows 1300-1420 (cols 1715-1750):', [(y, round(float(r4[y]), 2)) for y in range(1300, 1420, 2)])
    # crops
    im.crop((870, 0, 1755, 400)).save(os.path.join(HERE, 'crop_logo.png'))
    im.crop((1500, 1300, 1755, 1620)).save(os.path.join(HERE, 'crop_credit.png'))
    im.crop((0, 0, 900, 530)).resize((450, 265)).save(os.path.join(HERE, 'crop_face_small.png'))
    im.crop((700, 1580, 1755, 2418)).resize((527, 419)).save(os.path.join(HERE, 'crop_ear_small.png'))
    im.crop((0, 380, 900, 780)).save(os.path.join(HERE, 'crop_discs.png'))


if __name__ == '__main__':
    main()
