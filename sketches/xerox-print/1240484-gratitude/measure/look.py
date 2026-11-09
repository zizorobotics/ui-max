"""Measure arena-1240484 (Agnes Martin, Gratitude): row and column profiles, zoomed and stretched crops.
Run: python sketches/xerox-print/1240484-gratitude/measure/look.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'analogue-glitch',
                   '1240484-gratitude-agnes-martin-2001-jpg', 'original.jpg')
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
H, W, _ = img.shape
print('size', W, H)

# row profile over the middle columns
rows = img[:, 40:360, :].mean(axis=1)
print('ROW PROFILE (y: r g b), mean over x 40..359')
for y in range(H):
    r, g, b = rows[y]
    print(f'{y:3d}: {r:6.1f} {g:6.1f} {b:6.1f}')

# column profile over the upper field and the lower field
up = img[30:170, :, :].mean(axis=0)
lo = img[225:370, :, :].mean(axis=0)
print('COLUMN PROFILE (x: upper r g b | lower r g b)')
for x in range(W):
    print(f'{x:3d}: {up[x,0]:6.1f} {up[x,1]:6.1f} {up[x,2]:6.1f} | {lo[x,0]:6.1f} {lo[x,1]:6.1f} {lo[x,2]:6.1f}')

# stretched contrast of the whole picture (the field's streaks made visible)
g = img.mean(axis=2)
field = g[30:170, 30:370]
lo_v, hi_v = np.percentile(field, 1), np.percentile(field, 99)
st = np.clip((g - lo_v) / max(hi_v - lo_v, 1e-6), 0, 1) * 255
Image.fromarray(st.astype(np.uint8)).resize((800, 800), Image.NEAREST).save(os.path.join(HERE, 'stretch.png'))

# zoomed crops
def crop(x0, y0, x1, y1, k, name):
    c = img[y0:y1, x0:x1, :].astype(np.uint8)
    Image.fromarray(c).resize(((x1 - x0) * k, (y1 - y0) * k), Image.NEAREST).save(os.path.join(HERE, name))

crop(0, 0, 80, 60, 8, 'zoom_topleft.png')
crop(0, 170, 100, 220, 8, 'zoom_bands_left.png')
crop(300, 170, 400, 220, 8, 'zoom_bands_right.png')
crop(320, 340, 400, 400, 8, 'zoom_bottomright.png')

# field statistics
f = img[30:170, 30:370, :]
print('upper field mean', f.reshape(-1, 3).mean(axis=0), 'std', f.reshape(-1, 3).std(axis=0))
f2 = img[225:370, 30:370, :]
print('lower field mean', f2.reshape(-1, 3).mean(axis=0), 'std', f2.reshape(-1, 3).std(axis=0))
# streak structure: std of column means vs std of row means inside the field
gf = g[30:170, 30:370]
print('field grey: std of column means', gf.mean(axis=0).std(), 'std of row means', gf.mean(axis=1).std(), 'pixel std', gf.std())
gf2 = g[225:370, 30:370]
print('lower grey: std of column means', gf2.mean(axis=0).std(), 'std of row means', gf2.mean(axis=1).std(), 'pixel std', gf2.std())
# autocorrelation of the column profile (the streak spacing)
cp = gf.mean(axis=0) - gf.mean()
ac = np.correlate(cp, cp, 'full')[len(cp) - 1:]
ac = ac / ac[0]
print('column autocorr lags 0..20', np.round(ac[:21], 3))
# vertical coherence: correlation between the upper and lower halves of the field per column
a = g[30:100, 30:370].mean(axis=0)
b = g[100:170, 30:370].mean(axis=0)
print('upper-vs-lower column corr', np.corrcoef(a, b)[0, 1])
