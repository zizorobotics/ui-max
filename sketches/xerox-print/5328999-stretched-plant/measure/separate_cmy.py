"""Measure arena-5328999 again: the copier's dyes are cyan, magenta and yellow, not red and cyan.

The light ground is a rose pink whose blue is above its green (#e59bac), while the solid red (#db2211) absorbs more
blue than green: two dyes, magenta (alone in the haze) and yellow (added in the solids). So the print is solved as
three subtractive dyes in log space (Beer-Lambert, as separate.py), with
  cyan    the solid cyan's log transmittance (density 1);
  magenta the median direction of the rose-pink pixels, scaled so that magenta + yellow make the solid red;
  yellow  what the solid red needs beyond magenta, kept a yellow (no red absorption, green a sixth of blue).
Writes plate_c.png, plate_m.png, plate_y.png (dark = density) and inks_cmy.json; prints the dye colours.
Run: python sketches/xerox-print/5328999-stretched-plant/measure/separate_cmy.py
"""
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '5328999-sonia-landy-sheridan-stretched-plant-2-1', 'original.jpg')


def to_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hexs(c):
    s = np.clip(np.round(to_srgb(c) * 255), 0, 255).astype(int)
    return '#%02x%02x%02x' % tuple(s)


def nnls3(flat, A, iters=3):
    """per-pixel non-negative solve of flat = x A^T (3 unknowns), by clipping and re-fitting the free ones"""
    x = flat @ np.linalg.pinv(A).T
    for _ in range(iters):
        neg = x < 0
        if not neg.any():
            break
        x = np.maximum(x, 0)
        pats = neg[:, 0] * 1 + neg[:, 1] * 2 + neg[:, 2] * 4
        for p in np.unique(pats):
            if p == 0:
                continue
            idx = np.where(pats == p)[0]
            free = [k for k in range(3) if not (p >> k) & 1]
            xx = np.zeros((len(idx), 3))
            if free:
                xx[:, free] = flat[idx] @ np.linalg.pinv(A[:, free]).T
            x[idx] = np.maximum(xx, 0)
    return x


def main():
    im = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64) / 255.0
    H, W, _ = im.shape
    lin = to_lin(im)
    inks = json.load(open(os.path.join(HERE, 'inks.json')))
    paper = np.array(inks['paper_lin'])
    red = np.array(inks['red_lin'])
    cyan = np.array(inks['cyan_lin'])
    x0, y0, x1, y1 = 75, 30, 1590, 2010
    body = im[y0:y1, x0:x1].reshape(-1, 3)
    L = np.log(np.maximum(to_lin(body), 1e-4) / paper)
    r, g, b = body[:, 0], body[:, 1], body[:, 2]
    pink = (r > 0.82) & (g > 0.45) & (g < 0.78) & (b > g + 0.04) & (r - g > 0.15)
    dirs = L[pink] / L[pink][:, 1:2]                     # normalised by the green absorption
    m_dir = np.median(dirs, axis=0)                      # (R, G=1, B) per unit of green
    print('rose-pink pixels', int(pink.sum()), ' magenta direction (R, G, B per G):', np.round(m_dir, 3))
    Lr = np.log(red / paper)
    # solid red = s * m_dir * (-1) ... in absorption terms (negative logs): Lr = s * m + y, y = (0, yg, yb), yg = yb / 6
    m = m_dir                                            # positive ratios; absorption a = -L
    aR = -Lr
    # aR_G = s * m_G + yb / 6 ; aR_B = s * m_B + yb   (m_G = 1)
    # from B: yb = aR_B - s m_B ; G: aR_G = s + (aR_B - s m_B) / 6  ->  s (1 - m_B / 6) = aR_G - aR_B / 6
    s = (aR[1] - aR[2] / 6.0) / (1.0 - m[2] / 6.0)
    yb = aR[2] - s * m[2]
    a_mag = s * m
    a_yel = np.array([0.0, yb / 6.0, yb])
    a_cya = -np.log(cyan / paper)
    print('magenta absorption', np.round(a_mag, 3), ' yellow', np.round(a_yel, 3), ' cyan', np.round(a_cya, 3))
    mag_c, yel_c, cya_c = paper * np.exp(-a_mag), paper * np.exp(-a_yel), paper * np.exp(-a_cya)
    print('dyes at density 1: cyan', hexs(cya_c), ' magenta', hexs(mag_c), ' yellow', hexs(yel_c), ' paper', hexs(paper))
    print('check: magenta x yellow', hexs(paper * np.exp(-a_mag - a_yel)), ' vs solid red', hexs(red))
    A = -np.stack([a_cya, a_mag, a_yel], axis=1)         # columns: log transmittance per unit density
    Lall = np.log(np.maximum(lin, 1e-4) / paper).reshape(-1, 3)
    x = nnls3(Lall, A)
    cov = np.clip(x.reshape(H, W, 3), 0, 1.5)
    rec = paper * np.exp(cov.reshape(-1, 3) @ A.T).reshape(H, W, 3)
    err = np.abs(to_srgb(rec) - im)[y0:y1, x0:x1].mean()
    print('model residual (mean abs sRGB)', round(float(err), 4))
    for k, n in enumerate(['c', 'm', 'y']):
        c = np.clip(cov[:, :, k], 0, 1)
        Image.fromarray((255 * (1 - c)).astype(np.uint8)).save(os.path.join(HERE, 'plate_%s.png' % n))
        inside = c[y0:y1, x0:x1]
        print('%s density mean %.3f  share>0.5 %.3f' % (n, inside.mean(), (inside > 0.5).mean()))
    json.dump({'paper': hexs(paper), 'c': hexs(cya_c), 'm': hexs(mag_c), 'y': hexs(yel_c),
               'paper_lin': paper.tolist(), 'c_lin': cya_c.tolist(), 'm_lin': mag_c.tolist(), 'y_lin': yel_c.tolist()},
              open(os.path.join(HERE, 'inks_cmy.json'), 'w'), indent=1)
    return 0


if __name__ == '__main__':
    sys.exit(main())
