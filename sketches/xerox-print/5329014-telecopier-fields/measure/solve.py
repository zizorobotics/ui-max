"""Solve arena-5329014 (Sheridan, a 3M Color-in-Color print of a telecopied plant) into its three dye plates.

The same machine as arena-5328999 (stretched-plant-dyes): thermal dye transfer, cyan, magenta and yellow passes.
Here the yellow and magenta lie as raw fields, so each dye's direction is read off its own field:
  yellow   the median log transmittance of the yellow field (density 1 = the field);
  magenta  the median of the magenta field;
  cyan     arena-5328999's cyan direction (the same dye; this print has no cyan field), scaled so the darkest
           blue-violet outlines (cyan over magenta) reach density ~1.
Paper is the sheet's lightest (99.5th percentile per channel inside the sheet). Per pixel, a non-negative least-squares
solve in log space (Beer-Lambert) gives the three densities; writes plate_c/m/y.png (dark = density), inks.json, and
prints the sheet's edges, the dye colours and the residual.
Run: python sketches/xerox-print/5329014-telecopier-fields/measure/solve.py [measure]
"""
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '5329014-sonia-landy-sheridan-telecopier-stretche', 'original.jpg')
CYAN_5328999 = np.array([3.127, 1.06, 0.311])      # absorption of the cyan dye at density 1 (arena-5328999)
SHEET = (8, 9, 1619, 2091)                          # x0, y0, x1, y1: the print inside the black table (measure)
YELLOW_BOX = (480, 300, 760, 1000)
MAGENTA_BOX = (960, 500, 1120, 1500)
SCALE = 1.5                                         # plates hold density / SCALE (paper's density param puts it back)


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


def measure(im):
    luma = im @ np.array([0.2126, 0.7152, 0.0722])
    H, W = luma.shape
    print('size', W, H)
    print('top rows 0..40 (cols 300-1400):', ' '.join('%d' % round(v * 99) for v in luma[0:40, 300:1400].mean(axis=1)))
    print('bottom rows %d..:' % (H - 40), ' '.join('%d' % round(v * 99) for v in luma[H - 40:H, 300:1400].mean(axis=1)))
    print('left cols 0..40 (rows 300-1800):', ' '.join('%d' % round(v * 99) for v in luma[300:1800, 0:40].mean(axis=0)))
    print('right cols %d..:' % (W - 60), ' '.join('%d' % round(v * 99) for v in luma[300:1800, W - 60:W].mean(axis=0)))
    med = lambda b: np.median(im[b[1]:b[3], b[0]:b[2]].reshape(-1, 3), axis=0)
    print('table (top strip)', hexs(to_lin(np.median(im[0:6, 200:1400].reshape(-1, 3), axis=0))))


def main():
    im = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64) / 255.0
    if len(sys.argv) > 1 and sys.argv[1] == 'measure':
        measure(im)
        return 0
    H, W, _ = im.shape
    lin = to_lin(im)
    x0, y0, x1, y1 = SHEET
    body = lin[y0:y1, x0:x1].reshape(-1, 3)
    paper = np.percentile(body, 99.5, axis=0)
    yel = np.median(lin[YELLOW_BOX[1]:YELLOW_BOX[3], YELLOW_BOX[0]:YELLOW_BOX[2]].reshape(-1, 3), axis=0)
    mag = np.median(lin[MAGENTA_BOX[1]:MAGENTA_BOX[3], MAGENTA_BOX[0]:MAGENTA_BOX[2]].reshape(-1, 3), axis=0)
    a_y = -np.log(yel / paper)
    a_m = -np.log(mag / paper)
    a_c = CYAN_5328999.copy()
    print('paper', hexs(paper), ' yellow field', hexs(yel), ' magenta field', hexs(mag))
    print('absorption yellow', np.round(a_y, 3), ' magenta', np.round(a_m, 3), ' cyan (5328999)', np.round(a_c, 3))
    A = -np.stack([a_c, a_m, a_y], axis=1)
    Lall = np.log(np.maximum(lin, 1e-4) / paper).reshape(-1, 3)
    x = nnls3(Lall, A)
    dens = x.reshape(H, W, 3)
    # cyan's scale: its 99.5th percentile inside the sheet should be about 1 (the darkest outlines)
    c99 = float(np.percentile(dens[y0:y1, x0:x1, 0], 99.5))
    print('cyan density p99.5 before scaling %.3f' % c99)
    if c99 > 0.2:
        a_c = a_c * c99
        A = -np.stack([a_c, a_m, a_y], axis=1)
        x = nnls3(Lall, A)
        dens = x.reshape(H, W, 3)
    cov = np.clip(dens, 0, 1.5)
    rec = paper * np.exp(cov.reshape(-1, 3) @ A.T).reshape(H, W, 3)
    err = np.abs(to_srgb(rec) - im)[y0:y1, x0:x1].mean()
    print('model residual (mean abs sRGB) %.4f' % err)
    cols = {'c': paper * np.exp(-a_c), 'm': paper * np.exp(-a_m), 'y': paper * np.exp(-a_y)}
    print('dyes at density 1: cyan', hexs(cols['c']), ' magenta', hexs(cols['m']), ' yellow', hexs(cols['y']), ' paper', hexs(paper))
    print('checks: c+m', hexs(paper * np.exp(-a_c - a_m)), ' c+y', hexs(paper * np.exp(-a_c - a_y)), ' all', hexs(paper * np.exp(-a_c - a_m - a_y)))
    for k, n in enumerate(['c', 'm', 'y']):
        c = np.clip(cov[:, :, k] / SCALE, 0, 1)          # stored as density / SCALE: the fields reach 1.1-1.5
        Image.fromarray((255 * (1 - c) + 0.5).astype(np.uint8)).save(os.path.join(HERE, 'plate_%s.png' % n))
        inside = cov[y0:y1, x0:x1, k]
        print('%s density mean %.3f  p99 %.3f  share>1 %.4f' % (n, inside.mean(), np.percentile(inside, 99), (inside > 1).mean()))
    json.dump({'paper': hexs(paper), 'c': hexs(cols['c']), 'm': hexs(cols['m']), 'y': hexs(cols['y']),
               'paper_lin': paper.tolist(), 'c_lin': cols['c'].tolist(), 'm_lin': cols['m'].tolist(), 'y_lin': cols['y'].tolist(),
               'residual': round(float(err), 4)}, open(os.path.join(HERE, 'inks_cmy.json'), 'w'), indent=1)
    return 0


if __name__ == '__main__':
    sys.exit(main())
