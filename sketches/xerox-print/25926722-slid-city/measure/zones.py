"""Zone means (grey) of the reference and our render, and the 8x8 region grey differences.
Run: python sketches/xerox-print/25926722-slid-city/measure/zones.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '25926722-bruno-munari-xerografia-originale-1968', 'original.png')
OURS = os.path.join(HERE, '..', 'renders', 'frame_000.png')
a = np.asarray(Image.open(REF).convert('L')).astype(np.float64)
b = np.asarray(Image.open(OURS).convert('L')).astype(np.float64)
H, W = a.shape
zones = {'lid top-left': (0, 300, 0, 100), 'lid top strip': (0, 25, 500, 1100), 'top right': (0, 150, 1700, 1850),
         'bottom band': (1220, 1290, 480, 1100), 'bottom right': (1200, 1290, 1150, 1850), 'right edge': (0, 1297, 1860, 1900),
         'middle': (400, 1100, 300, 1600)}
for n, (y0, y1, x0, x1) in zones.items():
    za, zb = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    print(f'{n:14s} ref {za.mean():6.1f} (p10 {np.percentile(za, 10):5.1f} p90 {np.percentile(za, 90):5.1f}) | ours {zb.mean():6.1f} (p10 {np.percentile(zb, 10):5.1f} p90 {np.percentile(zb, 90):5.1f})')
print('whole: ref mean', round(a.mean(), 1), 'ours', round(b.mean(), 1), '| share under 100: ref', round(float((a < 100).mean()), 3), 'ours', round(float((b < 100).mean()), 3))
print('8x8 grey means: ref / ours')
ch, cw = H // 8, W // 8
for j in range(8):
    print(' '.join(f'{a[j*ch:(j+1)*ch, i*cw:(i+1)*cw].mean():5.0f}/{b[j*ch:(j+1)*ch, i*cw:(i+1)*cw].mean():3.0f}' for i in range(8)))
