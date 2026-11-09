"""Fit the field of arena-1240485 as two Beer-Lambert washes on a gesso tone: a blue wash of even density and a warm
grey wash whose density G(x, y) varies (thinner to the bottom left, pooled under the stripe, thin at the left and bottom
edges). The log colour of the smoothed field is fitted per channel as alpha_k + beta_k * G, G a sum of a cubic in
(u, v) and three edge exponentials whose widths are searched. Prints the coefficients for load.wgsl and the inks.
Run: python sketches/xerox-print/1240485-two-squares/measure/fit.py
"""
import os
import itertools
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'analogue-glitch',
                   '1240485-agnes-martin-jpg', 'original.jpg')
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64) / 255.0
lin = np.where(img <= 0.04045, img / 12.92, ((img + 0.055) / 1.055) ** 2.4)
H, W = lin.shape[:2]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)

mask = (yy >= 54) & (yy <= 397) & (xx >= 4) & (xx <= 396)
for (x0, y0, x1, y1) in [(29.5, 71.5, 95.5, 137.6), (294.6, 294.4, 361.4, 361.9)]:
    mask &= ~((xx >= x0 - 4) & (xx <= x1 + 4) & (yy >= y0 - 4) & (yy <= y1 + 4))
mf = mask.astype(np.float64)


def box(a, k):
    pad = np.pad(a, ((k + 1, k), (k + 1, k)), mode='constant')
    c = np.cumsum(np.cumsum(pad, axis=0), axis=1)
    n = 2 * k + 1
    return c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]


lg = np.log(np.maximum(lin, 1e-4))
K = 4
den = box(mf, K)
sm = np.stack([box(lg[..., c] * mf, K) for c in range(3)], axis=-1) / np.maximum(den, 1e-6)[..., None]
sel = mask & (den > 0.85 * (2 * K + 1) ** 2)
sel[::1, :] &= ((yy.astype(int) % 2 == 0) & (xx.astype(int) % 2 == 0))
ys, xs = yy[sel], xx[sel]
obs = sm[sel]                       # n x 3 log colours
luma = obs @ np.array([0.2126, 0.7152, 0.0722])
u, v = xs / W, ys / H


def basis(xs, ys, wl, wt, wb):
    u, v = xs / W, ys / H
    return np.stack([np.ones_like(u), u, v, u * u, u * v, v * v, u ** 3, v ** 3,
                     np.exp(-(xs - 3.0) / wl), np.exp(-np.maximum(ys - 57.0, 0.0) / wt), np.exp(-(398.0 - ys) / wb)], axis=1)


best = None
for wl, wt, wb in itertools.product([3, 5, 8, 12, 20, 30, 45], [3, 5, 8, 12, 18, 26], [3, 5, 8, 12, 18]):
    B = basis(xs, ys, wl, wt, wb)
    coef, *_ = np.linalg.lstsq(B, luma, rcond=None)
    r = luma - B @ coef
    s = float(np.sqrt((r ** 2).mean()))
    if best is None or s < best[0]:
        best = (s, wl, wt, wb, coef)
s, wl, wt, wb, coef = best
print(f'log-luma fit rms {s:.4f} with widths left {wl} top {wt} bottom {wb}')
B = basis(xs, ys, wl, wt, wb)
G = B[:, 1:] @ coef[1:]             # the varying part (no constant)
gmin, gmax = G.min(), G.max()
print('G range', round(float(gmin), 4), round(float(gmax), 4))
# normalise: G' = (gmax - G) / (gmax - gmin): 0 where the field is lightest, 1 where darkest (density of the grey wash)
D = (gmax - G) / (gmax - gmin)
A = np.stack([np.ones_like(D), D], axis=1)
ab = []
for c in range(3):
    cf, *_ = np.linalg.lstsq(A, obs[:, c], rcond=None)
    rr = obs[:, c] - A @ cf
    ab.append(cf)
    print(f'channel {c}: alpha {cf[0]:.4f} beta {cf[1]:.4f} (transmittance per unit density {np.exp(cf[1]):.4f}) rms {np.sqrt((rr ** 2).mean()):.4f}')
ab = np.array(ab)
# the density shader wants D(x, y) = (gmax - sum coef_i basis_i) / (gmax - gmin); write it as d0 + sum d_i basis_i
d = -coef[1:] / (gmax - gmin)
d0 = gmax / (gmax - gmin)
names = ['u', 'v', 'uu', 'uv', 'vv', 'uuu', 'vvv', 'eleft', 'etop', 'ebottom']
print('density D = d0 + sum d_i * basis_i with')
print('  d0', round(float(d0), 5))
for n, val in zip(names, d):
    print(f'  {n}', round(float(val), 5))
print('  widths wl wt wb', wl, wt, wb)
# colours at D = 0 and D = 1 (linear)
c0 = np.exp(ab[:, 0])
c1 = np.exp(ab[:, 0] + ab[:, 1])
print('field colour at D=0 (linear)', np.round(c0, 4), ' at D=1', np.round(c1, 4))
# cream band and stripe and squares, linear means
def mean_lin(y0, y1, x0, x1):
    return lin[y0:y1, x0:x1].reshape(-1, 3).mean(axis=0)
cream = mean_lin(6, 32, 10, 390)
stripe = mean_lin(38, 49, 10, 390)
sq = mean_lin(76, 133, 34, 91)
sq2 = mean_lin(299, 357, 299, 357)
print('cream linear', np.round(cream, 4), 'stripe linear', np.round(stripe, 4), 'squares', np.round(sq, 4), np.round(sq2, 4))
# residual structure: column means of the fine residual (log luma minus model) over the field
full = np.full((H, W), np.nan)
lum_full = lg @ np.array([0.2126, 0.7152, 0.0722])
Bf = basis(xx.ravel(), yy.ravel(), wl, wt, wb)
model = (Bf @ coef).reshape(H, W)
res = np.where(mask, lum_full - model, np.nan)
colm = np.nanmean(res[60:390], axis=0)
rowm = np.nanmean(res[:, 110:280], axis=1)
print('residual: pixel std', round(float(np.nanstd(res)), 4), 'column-mean std', round(float(np.nanstd(colm[6:394])), 4),
      'row-mean std', round(float(np.nanstd(rowm[56:396])), 4))
print('column means of the residual every 4 px (x 4..396):')
print(' '.join(f'{v:+.3f}' for v in colm[4:397:4]))
ok = ~np.isnan(colm[4:397])
cm = np.nan_to_num(colm[4:397])
cm = cm - cm[ok].mean()
ac = np.correlate(cm, cm, 'full')[len(cm) - 1:]
print('column residual autocorr lags 0..40 step 4', np.round(ac[:41:4] / ac[0], 3))
im = np.clip((np.nan_to_num(res) + 0.12) / 0.24, 0, 1) * 255
Image.fromarray(im.astype(np.uint8)).resize((800, 806), Image.NEAREST).save(os.path.join(HERE, 'residual_ref.png'))
