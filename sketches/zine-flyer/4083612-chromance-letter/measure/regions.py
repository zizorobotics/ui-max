"""Mean grey and ink share (< 0.5) per paste-up region, the reference against our render; and 1:1 side-by-side crops.

python sketches/zine-flyer/4083612-chromance-letter/measure/regions.py
"""
import glob
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PIECE = os.path.abspath(os.path.join(HERE, '..'))
ROOT = os.path.abspath(os.path.join(PIECE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'demoscene-papers', '4083612-mr-wax-to-rough-19940908-p1-jpg', 'original.jpg')
REGIONS = {
    'face': (0, 0, 885, 518),
    'logo box': (892, 6, 1745, 380),
    'discs top': (0, 530, 1755, 748),
    'discs right': (895, 400, 1755, 520),
    'window': (10, 760, 1700, 1600),
    'discs bottom': (0, 1612, 1755, 1690),
    'discs left': (0, 1700, 748, 2418),
    'ear': (760, 1700, 1755, 2418),
}
CROPS = {'face': (100, 50, 600, 450), 'discs': (300, 520, 800, 760), 'ear': (900, 1800, 1400, 2200), 'letter': (0, 880, 700, 1120), 'logo': (950, 40, 1600, 360)}


def main():
    frames = sorted(glob.glob(os.path.join(PIECE, 'renders', '*.png')))
    frames = [f for f in frames if 'compare' not in os.path.basename(f) and 'side' not in os.path.basename(f)]
    ours_im = Image.open(frames[0]).convert('L')
    ref_im = Image.open(REF).convert('L')
    ours = np.asarray(ours_im, dtype=np.float32) / 255.0
    ref = np.asarray(ref_im, dtype=np.float32) / 255.0
    print('render:', os.path.basename(frames[0]), ours.shape)
    for name, (x0, y0, x1, y1) in REGIONS.items():
        a, b = ref[y0:y1, x0:x1], ours[y0:y1, x0:x1]
        print('%-13s ref mean %.3f ink %.3f | ours mean %.3f ink %.3f' % (name, a.mean(), (a < 0.5).mean(), b.mean(), (b < 0.5).mean()))
    for name, (x0, y0, x1, y1) in CROPS.items():
        w, h = x1 - x0, y1 - y0
        s = Image.new('L', (2 * w + 8, h), 128)
        s.paste(ref_im.crop((x0, y0, x1, y1)), (0, 0))
        s.paste(ours_im.crop((x0, y0, x1, y1)), (w + 8, 0))
        s.save(os.path.join(HERE, 'side_%s.png' % name))


if __name__ == '__main__':
    main()
