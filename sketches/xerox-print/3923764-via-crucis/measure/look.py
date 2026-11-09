"""Measure arena-3923764 (Maria Lai, Via Crucis di Ulassai, 1981): profiles across the card, the band and the field,
crops of the parts. Run: python sketches/xerox-print/3923764-via-crucis/measure/look.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '3923764-maria-lai-via-crucis-di-ulassai-1981', 'original.png')
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
H, W, _ = img.shape
g = img.mean(axis=2)
print('size', W, H)


def prof_row(y0, y1, step=4):
    m = img[y0:y1].mean(axis=0)
    print(f'ROW band y {y0}..{y1} (x: r g b)')
    for x in range(0, W, step):
        print(f'  {x:4d}: {m[x,0]:5.1f} {m[x,1]:5.1f} {m[x,2]:5.1f}')


def prof_col(x0, x1, step=4):
    m = img[:, x0:x1].mean(axis=1)
    print(f'COL band x {x0}..{x1} (y: r g b)')
    for y in range(0, H, step):
        print(f'  {y:4d}: {m[y,0]:5.1f} {m[y,1]:5.1f} {m[y,2]:5.1f}')


prof_row(1100, 1110)
prof_col(1300, 1310)


def crop(x0, y0, x1, y1, k, name):
    c = img[y0:y1, x0:x1].astype(np.uint8)
    Image.fromarray(c).resize(((x1 - x0) * k, (y1 - y0) * k), Image.NEAREST).save(os.path.join(HERE, name))


crop(100, 100, 420, 340, 3, 'zoom_topleft.png')
crop(1050, 330, 1300, 560, 3, 'zoom_stitches.png')
crop(230, 820, 480, 1060, 3, 'zoom_tangle.png')
crop(1400, 1880, 1640, 1990, 3, 'zoom_signature.png')
crop(1350, 1500, 1500, 1700, 3, 'zoom_bottomright.png')

# region statistics
for name, (x0, y0, x1, y1) in {'card': (40, 1900, 400, 2000), 'band': (170, 600, 210, 1400), 'field': (300, 300, 600, 600),
                               'field2': (900, 1700, 1300, 1900)}.items():
    r = img[y0:y1, x0:x1].reshape(-1, 3)
    print(name, 'mean', np.round(r.mean(axis=0), 1), 'std', np.round(r.std(axis=0), 1), 'p5', np.round(np.percentile(r, 5, axis=0), 1),
          'p95', np.round(np.percentile(r, 95, axis=0), 1))
