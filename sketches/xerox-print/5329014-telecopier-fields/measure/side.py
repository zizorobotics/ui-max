"""1:1 crops, the reference beside our render, and the detail numbers per crop (mean abs gradient).
python sketches/xerox-print/5329014-telecopier-fields/measure/side.py
"""
import glob
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PIECE = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(PIECE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '5329014-sonia-landy-sheridan-telecopier-stretche', 'original.jpg')
CROPS = {'edge': (820, 700, 1120, 1000), 'sprig': (300, 950, 700, 1250), 'top': (600, 10, 1100, 200), 'field': (500, 300, 800, 500)}


def grad(a):
    g = a @ np.array([0.2126, 0.7152, 0.0722])
    return float(np.abs(np.diff(g, axis=0)).mean() + np.abs(np.diff(g, axis=1)).mean())


def main():
    frame = [f for f in sorted(glob.glob(os.path.join(PIECE, 'renders', 'frame_*.png')))][0]
    ours = Image.open(frame).convert('RGB')
    ref = Image.open(REF).convert('RGB')
    for name, (x0, y0, x1, y1) in CROPS.items():
        a, b = ref.crop((x0, y0, x1, y1)), ours.crop((x0, y0, x1, y1))
        w, h = x1 - x0, y1 - y0
        s = Image.new('RGB', (2 * w + 6, h), (128, 128, 128))
        s.paste(a, (0, 0))
        s.paste(b, (w + 6, 0))
        s.save(os.path.join(HERE, 'side_%s.png' % name))
        A, B = np.asarray(a, dtype=np.float64) / 255, np.asarray(b, dtype=np.float64) / 255
        print('%-6s grad ref %.4f ours %.4f | mean ref %s ours %s' % (name, grad(A), grad(B),
              np.round(A.reshape(-1, 3).mean(0), 3), np.round(B.reshape(-1, 3).mean(0), 3)))


if __name__ == '__main__':
    main()
