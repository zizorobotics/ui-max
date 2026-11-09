"""Reference against our render: row and column means (sRGB), zone means, the 8x8 region differences.
Run: python sketches/xerox-print/1240485-two-squares/measure/rows.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'analogue-glitch',
                   '1240485-agnes-martin-jpg', 'original.jpg')
OURS = os.path.join(HERE, '..', 'renders', 'frame_000.png')
a = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
b = np.asarray(Image.open(OURS).convert('RGB')).astype(np.float64)
H, W = a.shape[:2]
b = b[:H, :W]
ra, rb = a[:, 110:280].mean(axis=1), b[:, 110:280].mean(axis=1)
print('ROWS  y: ref r g b | ours r g b | diff')
for y in list(range(0, 8)) + list(range(30, 80, 2)) + list(range(80, 380, 20)) + list(range(380, H)):
    d = rb[y] - ra[y]
    print(f'{y:3d}: {ra[y,0]:5.1f} {ra[y,1]:5.1f} {ra[y,2]:5.1f} | {rb[y,0]:5.1f} {rb[y,1]:5.1f} {rb[y,2]:5.1f} | {d[0]:+5.1f} {d[1]:+5.1f} {d[2]:+5.1f}')
ca, cb = a[150:285].mean(axis=0), b[150:285].mean(axis=0)
print('COLUMNS (field y 150..284) x: ref | ours | diff')
for x in list(range(0, 8)) + list(range(10, 390, 20)) + list(range(390, W)):
    d = cb[x] - ca[x]
    print(f'{x:3d}: {ca[x,0]:5.1f} {ca[x,1]:5.1f} {ca[x,2]:5.1f} | {cb[x,0]:5.1f} {cb[x,1]:5.1f} {cb[x,2]:5.1f} | {d[0]:+5.1f} {d[1]:+5.1f} {d[2]:+5.1f}')
zones = {'cream': (6, 32, 10, 390), 'stripe': (38, 49, 10, 390), 'under stripe': (53, 60, 110, 280),
         'field top': (60, 140, 110, 280), 'field mid': (150, 285, 110, 280), 'field bottom': (300, 380, 110, 280),
         'left low': (200, 380, 10, 100), 'left edge': (150, 390, 4, 12), 'right high': (60, 280, 300, 390),
         'square tl': (76, 133, 34, 91), 'square br': (299, 357, 299, 357),
         'corner bl': (370, 397, 4, 40), 'corner tr': (55, 80, 360, 396), 'cream low': (29, 35, 10, 390)}
print('ZONES: ref mean (std) | ours mean (std)')
for n, (y0, y1, x0, x1) in zones.items():
    za, zb = a[y0:y1, x0:x1].reshape(-1, 3), b[y0:y1, x0:x1].reshape(-1, 3)
    print(f'{n:13s} {np.round(za.mean(axis=0), 1)} ({np.round(za.std(axis=0), 1)}) | {np.round(zb.mean(axis=0), 1)} ({np.round(zb.std(axis=0), 1)})')
print('8x8 REGIONS: mean |diff| (sum of channels)')
ch, cw = H // 8, W // 8
for j in range(8):
    row = []
    for i in range(8):
        sa = a[j * ch:(j + 1) * ch, i * cw:(i + 1) * cw].reshape(-1, 3).mean(axis=0)
        sb = b[j * ch:(j + 1) * ch, i * cw:(i + 1) * cw].reshape(-1, 3).mean(axis=0)
        row.append(f'{np.abs(sb - sa).sum():5.1f}')
    print(' '.join(row))
ga, gb = a.mean(axis=2) / 255, b.mean(axis=2) / 255
for nm, g in (('ref', ga), ('ours', gb)):
    f = g[60:390, 110:280]
    det = np.abs(np.diff(f, axis=0)).mean() + np.abs(np.diff(f, axis=1)).mean()
    gx = np.abs(np.diff(f, axis=1)).mean()
    gy = np.abs(np.diff(f, axis=0)).mean()
    cm = g[60:290, 110:280].mean(axis=0)
    print(nm, 'field detail', round(float(det), 4), 'd/dx', round(float(gx), 4), 'd/dy', round(float(gy), 4),
          'column-mean std', round(float(cm.std() * 255), 2))
