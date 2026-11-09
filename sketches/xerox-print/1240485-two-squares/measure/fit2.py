"""Two varying densities: the blue wash thins toward the left edge (Db = 1 - s * exp(-(x - 3) / w)), the warm grey wash
has a density G(x, y) (a cubic in u, v plus the pooled line under the stripe and the bottom edge). Fitted on the
smoothed log colour by alternating least squares: ln c_k = alpha_k + a_k * E(x) + b_k * G(x, y).
With a tone of 1 the blue ink is exp(alpha_k) and its thinning s_k = -a_k / alpha_k should agree across channels.
Run: python sketches/xerox-print/1240485-two-squares/measure/fit2.py
"""
import os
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
K = 3
den = box(mf, K)
sm = np.stack([box(lg[..., c] * mf, K) for c in range(3)], axis=-1) / np.maximum(den, 1e-6)[..., None]
sel = mask & (den > 0.85 * (2 * K + 1) ** 2) & (yy.astype(int) % 2 == 0) & (xx.astype(int) % 2 == 0)
xs, ys = xx[sel], yy[sel]
obs = sm[sel]
n = len(xs)


def gbasis(xs, ys, wt, wb):
    u, v = xs / W, ys / H
    return np.stack([u, v, u * u, u * v, v * v, u ** 3, v ** 3,
                     np.exp(-np.maximum(ys - 57.0, 0.0) / wt), np.exp(-(398.0 - ys) / wb)], axis=1)


def solve(we, wt, wb, iters=40):
    E = np.exp(-(xs - 3.0) / we)
    Bg = gbasis(xs, ys, wt, wb)
    # init: G from the log luma
    luma = obs @ np.array([0.2126, 0.7152, 0.0722])
    A0 = np.column_stack([np.ones(n), E, Bg])
    th0, *_ = np.linalg.lstsq(A0, luma, rcond=None)
    theta = th0[2:]
    for _ in range(iters):
        G = Bg @ theta
        coefs = []
        for c in range(3):
            A = np.column_stack([np.ones(n), E, G])
            cf, *_ = np.linalg.lstsq(A, obs[:, c], rcond=None)
            coefs.append(cf)
        coefs = np.array(coefs)
        # given b_k, solve theta (shared) with alpha_k, a_k per channel
        rows, rhs = [], []
        for c in range(3):
            blk = np.zeros((n, 6 + Bg.shape[1]))
            blk[:, 2 * c] = 1.0
            blk[:, 2 * c + 1] = E
            blk[:, 6:] = coefs[c, 2] * Bg
            rows.append(blk)
            rhs.append(obs[:, c])
        M = np.vstack(rows)
        sol, *_ = np.linalg.lstsq(M, np.concatenate(rhs), rcond=None)
        theta = sol[6:]
    G = Bg @ theta
    res = []
    for c in range(3):
        pred = coefs[c, 0] + coefs[c, 1] * E + coefs[c, 2] * G
        res.append(obs[:, c] - pred)
    res = np.array(res)
    return float(np.sqrt((res ** 2).mean())), coefs, theta, G, res


best = None
for we in (4, 8, 14, 22, 35, 55, 80):
    for wt in (4, 6, 9):
        for wb in (6, 12, 20):
            s, coefs, theta, G, res = solve(we, wt, wb, iters=15)
            if best is None or s < best[0]:
                best = (s, we, wt, wb)
s, we, wt, wb = best
s, coefs, theta, G, res = solve(we, wt, wb, iters=60)
print(f'two-density fit rms {s:.4f} (per channel {np.round(np.sqrt((res ** 2).mean(axis=1)), 4)}) widths left {we} top {wt} bottom {wb}')
gmin, gmax = G.min(), G.max()
# normalise G to D in [0, 1] with b_k the log transmittance per unit D; sign so that D grows where the colour darkens
sign = 1.0 if coefs[:, 2].mean() < 0 else -1.0
if sign > 0:
    D = (G - gmin) / (gmax - gmin)
    alpha = coefs[:, 0] + coefs[:, 2] * gmin
    bk = coefs[:, 2] * (gmax - gmin)
    d0 = -gmin / (gmax - gmin)
    dcoef = theta / (gmax - gmin)
else:
    D = (gmax - G) / (gmax - gmin)
    alpha = coefs[:, 0] + coefs[:, 2] * gmax
    bk = -coefs[:, 2] * (gmax - gmin)
    d0 = gmax / (gmax - gmin)
    dcoef = -theta / (gmax - gmin)
ak = coefs[:, 1]
print('alpha (log colour, blue wash full, grey D=0, no thinning)', np.round(alpha, 4), '-> colour', np.round(np.exp(alpha), 4))
print('a (left thinning)', np.round(ak, 4), ' s_k = -a/alpha', np.round(-ak / alpha, 4))
print('b (grey per unit D)', np.round(bk, 4), '-> transmittance', np.round(np.exp(bk), 4))
names = ['u', 'v', 'uu', 'uv', 'vv', 'uuu', 'vvv', 'etop', 'ebottom']
print('D = d0 + sum d_i basis_i:  d0', round(float(d0), 5))
for nm, val in zip(names, dcoef):
    print(f'  {nm} {val:.5f}')
# check zones: model vs observed (sRGB)
def to_srgb(l):
    l = np.clip(l, 0, 1)
    return np.where(l <= 0.0031308, l * 12.92, 1.055 * l ** (1 / 2.4) - 0.055) * 255
E = np.exp(-(xs - 3.0) / we)
pred = alpha[None, :] + ak[None, :] * E[:, None] + bk[None, :] * D[:, None]
for nm, (y0, y1, x0, x1) in {'field top': (60, 140, 110, 280), 'field mid': (150, 285, 110, 280),
                              'field bottom': (300, 380, 110, 280), 'left low': (200, 380, 10, 100),
                              'left edge': (150, 390, 4, 12), 'right high': (60, 280, 300, 390)}.items():
    m = (ys >= y0) & (ys < y1) & (xs >= x0) & (xs < x1)
    print(f'{nm:12s} obs {np.round(to_srgb(np.exp(obs[m]).mean(axis=0)), 1)} model {np.round(to_srgb(np.exp(pred[m]).mean(axis=0)), 1)}')
print('D range on the samples', round(float(D.min()), 3), round(float(D.max()), 3))
