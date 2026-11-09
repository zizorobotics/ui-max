"""Measure arena-5328999 (Sheridan, Stretched Plant 2): split the colour-copier print into its ink plates.

A colour copier lays its toners one pass at a time; on paper they multiply (subtractive). In linear light
    observed = paper * T_red^a * T_cyan^b * T_black^c      (T = ink / paper, per channel)
so log(observed / paper) = a log T_red + b log T_cyan + c log T_black: three channels, three unknowns, solved per
pixel by non-negative least squares (a tiny projected solve). The coverage maps say where each pass printed:
the sprig instances per ink, the mottled ground per ink, the long lines.

Writes into this folder: inks.json (the sampled paper and inks), plate_red.png, plate_cyan.png, plate_black.png
(coverage 0..1 as grey, ink dark), and 1:1 crops of the sprig instances (crop_*.png) for looking.
Run: python sketches/xerox-print/5328999-stretched-plant/measure/separate.py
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


def main():
    im = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64) / 255.0
    H, W, _ = im.shape
    print('size', W, H)
    lin = to_lin(im)
    # the print's own area (the dark copy edge at the left and the black frame are outside it)
    x0, y0, x1, y1 = 75, 30, 1590, 2010
    body = lin[y0:y1, x0:x1].reshape(-1, 3)
    srgb = im[y0:y1, x0:x1].reshape(-1, 3)
    r, g, b = srgb[:, 0], srgb[:, 1], srgb[:, 2]
    luma = 0.2126 * body[:, 0] + 0.7152 * body[:, 1] + 0.0722 * body[:, 2]
    # paper: the brightest, least saturated pixels
    sat = srgb.max(1) - srgb.min(1)
    paper_sel = (luma > np.percentile(luma, 97)) & (sat < 0.06)
    paper = np.median(body[paper_sel], axis=0)
    # solid red: r high, g and b low
    red_sel = (r > 0.75) & (g < 0.25) & (b < 0.3)
    cyan_sel = (r < 0.3) & (g > 0.5) & (b > 0.75)
    black_sel = (srgb.max(1) < 0.12)
    red = np.median(body[red_sel], axis=0)
    cyan = np.median(body[cyan_sel], axis=0)
    black = np.median(body[black_sel], axis=0)
    print('paper', hexs(paper), int(paper_sel.sum()))
    print('red  ', hexs(red), int(red_sel.sum()))
    print('cyan ', hexs(cyan), int(cyan_sel.sum()))
    print('black', hexs(black), int(black_sel.sum()))
    # overlap of red and cyan in multiply: what would the dark be?
    print('red x cyan (multiply)', hexs(red * cyan / paper))

    eps = 1e-4
    L = np.log(np.maximum(lin, eps) / paper)            # H, W, 3   (<= 0 where ink)
    A = np.stack([np.log(red / paper), np.log(cyan / paper), np.log(np.maximum(black, eps) / paper)], axis=1)  # 3x3
    # projected gradient / NNLS on 3 unknowns per pixel: solve unconstrained then clip and re-solve on the active set
    Ainv = np.linalg.pinv(A)
    flat = L.reshape(-1, 3)
    x = flat @ Ainv.T
    for _ in range(3):
        neg = x < 0
        if not neg.any():
            break
        x = np.maximum(x, 0)
        # re-fit the free unknowns with the clipped ones held at 0 (per pattern of active sets)
        pats = neg[:, 0] * 1 + neg[:, 1] * 2 + neg[:, 2] * 4
        for p in np.unique(pats):
            if p == 0:
                continue
            idx = np.where(pats == p)[0]
            free = [k for k in range(3) if not (p >> k) & 1]
            if not free:
                x[idx] = 0
                continue
            sub = A[:, free]
            sol = flat[idx] @ np.linalg.pinv(sub).T
            xx = np.zeros((len(idx), 3))
            xx[:, free] = sol
            x[idx] = np.maximum(xx, 0)
    cov = np.clip(x.reshape(H, W, 3), 0, 1.5)
    names = ['red', 'cyan', 'black']
    for k, n in enumerate(names):
        c = np.clip(cov[:, :, k], 0, 1)
        Image.fromarray((255 * (1 - c)).astype(np.uint8)).save(os.path.join(HERE, 'plate_%s.png' % n))
        inside = c[y0:y1, x0:x1]
        print('%-5s coverage mean %.3f  share>0.5 %.3f  share>0.15 %.3f' % (n, inside.mean(), (inside > 0.5).mean(), (inside > 0.15).mean()))
    # residual: how well does the 3-ink model explain the picture
    rec = paper * np.exp((cov.reshape(-1, 3) @ A.T)).reshape(H, W, 3)
    err = np.abs(to_srgb(rec) - im)[y0:y1, x0:x1].mean()
    print('model residual (mean abs sRGB)', round(float(err), 4))
    small = Image.fromarray((255 * to_srgb(rec)).astype(np.uint8)).resize((W // 3, H // 3), Image.LANCZOS)
    small.save(os.path.join(HERE, 'model_small.png'))
    json.dump({'paper': hexs(paper), 'red': hexs(red), 'cyan': hexs(cyan), 'black': hexs(black),
               'paper_lin': paper.tolist(), 'red_lin': red.tolist(), 'cyan_lin': cyan.tolist(), 'black_lin': black.tolist(),
               'body': [x0, y0, x1, y1]},
              open(os.path.join(HERE, 'inks.json'), 'w'), indent=1)
    crops = {
        'mid_red': (430, 430, 1100, 1100),
        'top_red': (913, 105, 1470, 588),
        'left_cyan': (63, 651, 546, 1197),
        'right': (882, 924, 1637, 1386),
        'bottom_cyan': (157, 1533, 756, 2090),
    }
    for n, (a, b_, c, d) in crops.items():
        Image.fromarray((255 * im[b_:d, a:c]).astype(np.uint8)).save(os.path.join(HERE, 'crop_%s.png' % n))
    return 0


if __name__ == '__main__':
    sys.exit(main())
