"""Reference against our render, row by row and column by column (sRGB means), plus the 8x8 region means' differences.
Run: python sketches/xerox-print/1240484-gratitude/measure/rows.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'analogue-glitch',
                   '1240484-gratitude-agnes-martin-2001-jpg', 'original.jpg')
OURS = os.path.join(HERE, '..', 'renders', 'frame_000.png')
a = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
b = np.asarray(Image.open(OURS).convert('RGB')).astype(np.float64)
ra, rb = a[:, 40:360].mean(axis=1), b[:, 40:360].mean(axis=1)
print('ROWS  y: ref r g b | ours r g b | diff')
for y in list(range(0, 24)) + list(range(30, 181, 30)) + list(range(180, 215)) + list(range(240, 361, 40)) + list(range(372, 400)):
    d = rb[y] - ra[y]
    print(f'{y:3d}: {ra[y,0]:5.1f} {ra[y,1]:5.1f} {ra[y,2]:5.1f} | {rb[y,0]:5.1f} {rb[y,1]:5.1f} {rb[y,2]:5.1f} | {d[0]:+5.1f} {d[1]:+5.1f} {d[2]:+5.1f}')
for name, (y0, y1) in {'upper': (30, 170), 'lower': (225, 370)}.items():
    ca, cb = a[y0:y1].mean(axis=0), b[y0:y1].mean(axis=0)
    print(f'COLUMNS ({name} field) x: ref | ours | diff')
    for x in list(range(0, 12)) + list(range(20, 381, 40)) + list(range(388, 400)):
        d = cb[x] - ca[x]
        print(f'{x:3d}: {ca[x,0]:5.1f} {ca[x,1]:5.1f} {ca[x,2]:5.1f} | {cb[x,0]:5.1f} {cb[x,1]:5.1f} {cb[x,2]:5.1f} | {d[0]:+5.1f} {d[1]:+5.1f} {d[2]:+5.1f}')
print('8x8 REGIONS: mean |diff| (sum of channels)')
for j in range(8):
    row = []
    for i in range(8):
        sa = a[j * 50:(j + 1) * 50, i * 50:(i + 1) * 50].reshape(-1, 3).mean(axis=0)
        sb = b[j * 50:(j + 1) * 50, i * 50:(i + 1) * 50].reshape(-1, 3).mean(axis=0)
        row.append(f'{np.abs(sb - sa).sum():5.1f}')
    print(' '.join(row))
ga, gb = a.mean(axis=2) / 255, b.mean(axis=2) / 255
for nm, g in (('ref', ga), ('ours', gb)):
    det = np.abs(np.diff(g, axis=0)).mean() + np.abs(np.diff(g, axis=1)).mean()
    print(nm, 'detail', round(float(det), 4))
