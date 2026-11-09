"""How fast arena-549724's stripes roll: the bright stripe centres down the top lobe's column (x 247..251, y 40..130)
in every frame.

python sketches/fourth-wall/549724-striped-knot/measure/roll.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    import sys
    src = sys.argv[1] if len(sys.argv) > 1 else 'gif'
    for k in range(20):
        f = os.path.join(HERE, 'gif', '%03d.png' % k) if src == 'gif' else os.path.join(HERE, '..', 'renders', 'frame_%03d.png' % k)
        a = np.asarray(Image.open(f).convert('L')).astype(np.float64) / 255.0
        col = a[40:131, 247:252].mean(axis=1)
        cents = []
        y = 0
        while y < len(col):
            if col[y] > 0.35:
                y1 = y
                while y1 < len(col) and col[y1] > 0.35:
                    y1 += 1
                w = col[y:y1]
                cents.append(round(40 + y + 0.5 + float((w * np.arange(len(w))).sum() / w.sum()), 1))
                y = y1
            else:
                y += 1
        print(k, cents)


if __name__ == '__main__':
    main()
