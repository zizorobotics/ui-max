"""Measure arena-1240485 (Agnes Martin, two black squares): row and column profiles, the squares' edges, the brush's
direction on the stretched field, zoomed crops.
Run: python sketches/xerox-print/1240485-two-squares/measure/look.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'analogue-glitch',
                   '1240485-agnes-martin-jpg', 'original.jpg')
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
H, W, _ = img.shape
print('size', W, H)

# row profile over columns clear of both squares (x 110..280)
rows = img[:, 110:280, :].mean(axis=1)
print('ROW PROFILE (y: r g b), mean over x 110..279')
for y in range(H):
    r, g, b = rows[y]
    print(f'{y:3d}: {r:6.1f} {g:6.1f} {b:6.1f}')

# column profiles: over the band (y 5..30), over the field between the squares (y 150..285)
band = img[5:30, :, :].mean(axis=0)
mid = img[150:285, :, :].mean(axis=0)
print('COLUMN PROFILE (x: band r g b | field y150-285 r g b)')
for x in range(W):
    print(f'{x:3d}: {band[x,0]:6.1f} {band[x,1]:6.1f} {band[x,2]:6.1f} | {mid[x,0]:6.1f} {mid[x,1]:6.1f} {mid[x,2]:6.1f}')

# the squares: grey profiles through their middles
g = img.mean(axis=2)
for name, (yr, xr) in {'top-left': ((90, 120), (20, 110)), 'bottom-right': ((315, 345), (285, 375))}.items():
    prof = g[yr[0]:yr[1], xr[0]:xr[1]].mean(axis=0)
    print(f'SQUARE {name} horizontal profile x {xr[0]}..{xr[1] - 1}:', ' '.join(f'{v:.0f}' for v in prof))
for name, (xr, yr) in {'top-left': ((45, 80), (55, 155)), 'bottom-right': ((310, 345), (280, 375))}.items():
    prof = g[yr[0]:yr[1], xr[0]:xr[1]].mean(axis=1)
    print(f'SQUARE {name} vertical profile y {yr[0]}..{yr[1] - 1}:', ' '.join(f'{v:.0f}' for v in prof))
sq1 = img[78:132, 36:90].reshape(-1, 3)
sq2 = img[300:355, 301:355].reshape(-1, 3)
print('square colours: top-left', sq1.mean(axis=0), sq1.std(axis=0), '| bottom-right', sq2.mean(axis=0), sq2.std(axis=0))

# stretched contrast of the whole picture (the field's streaks made visible)
field = g[150:285, 110:280]
lo_v, hi_v = np.percentile(field, 1), np.percentile(field, 99)
st = np.clip((g - lo_v) / max(hi_v - lo_v, 1e-6), 0, 1) * 255
Image.fromarray(st.astype(np.uint8)).resize((800, 806), Image.NEAREST).save(os.path.join(HERE, 'stretch.png'))

# direction: gradient energy across x (vertical streaks) against across y (horizontal streaks), on a lightly smoothed field
def smooth(a, k):
    c = np.cumsum(np.cumsum(np.pad(a, ((k + 1, k), (k + 1, k)), mode='edge'), axis=0), axis=1)
    n = 2 * k + 1
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]) / (n * n)

for k in (0, 1, 2, 4):
    f = smooth(g, k) if k else g
    ff = f[150:285, 110:280]
    gx = np.abs(np.diff(ff, axis=1)).mean()
    gy = np.abs(np.diff(ff, axis=0)).mean()
    print(f'smooth {k}: mean |d/dx| {gx:.3f}  mean |d/dy| {gy:.3f}  ratio x/y {gx / gy:.3f}')
gf = g[60:290, 110:280]
print('field grey: std of column means', gf.mean(axis=0).std(), 'std of row means', gf.mean(axis=1).std(), 'pixel std', gf.std())
cp = gf.mean(axis=0) - gf.mean()
ac = np.correlate(cp, cp, 'full')[len(cp) - 1:]
ac = ac / ac[0]
print('column autocorr lags 0..20', np.round(ac[:21], 3))
rp = gf.mean(axis=1) - gf.mean()
ac2 = np.correlate(rp, rp, 'full')[len(rp) - 1:]
ac2 = ac2 / ac2[0]
print('row autocorr lags 0..20', np.round(ac2[:21], 3))
a = g[60:170, 110:280].mean(axis=0)
b = g[170:290, 110:280].mean(axis=0)
print('upper-vs-lower column corr', np.corrcoef(a, b)[0, 1])

# field statistics by colour
for name, (y0, y1, x0, x1) in {'field mid': (150, 285, 110, 280), 'field top': (60, 140, 110, 280),
                                'field bottom': (300, 380, 110, 280), 'field left low': (200, 380, 10, 100),
                                'field right high': (60, 280, 300, 390)}.items():
    f = img[y0:y1, x0:x1].reshape(-1, 3)
    print(f'{name}: mean {np.round(f.mean(axis=0), 1)} std {np.round(f.std(axis=0), 2)}')

def crop(x0, y0, x1, y1, k, name):
    c = img[y0:y1, x0:x1, :].astype(np.uint8)
    Image.fromarray(c).resize(((x1 - x0) * k, (y1 - y0) * k), Image.NEAREST).save(os.path.join(HERE, name))

crop(0, 0, 80, 70, 8, 'zoom_topleft.png')
crop(320, 0, 400, 70, 8, 'zoom_topright.png')
crop(320, 340, 400, 403, 8, 'zoom_bottomright.png')
crop(0, 340, 80, 403, 8, 'zoom_bottomleft.png')
