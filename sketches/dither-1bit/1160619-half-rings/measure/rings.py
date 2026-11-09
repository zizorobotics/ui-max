"""Measure the half rings of arena-1160619 from the gif's own frames (measure/gif/NNN.png, from frames.py).

1. the centre and every band's inner and outer radius, from frame 0 (all halves aligned on the top);
2. per frame and per ring: the angle of the black half's middle (circular mean of the dark samples on the ring's
   mid radius) and its dark share (0.5 for a half ring);
3. per ring: the turn over the loop (unwrapped), fitted as rate (turns per loop) and phase.

python sketches/dither-1bit/1160619-half-rings/measure/rings.py
"""
import glob
import json
import math
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def load(k):
    return np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k)), dtype=np.float64) / 255.0


def bilinear(img, x, y):
    h, w = img.shape
    x = np.clip(x, 0, w - 1.001)
    y = np.clip(y, 0, h - 1.001)
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = x - x0
    fy = y - y0
    a = img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx
    b = img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


def runs(profile, thr=0.5):
    """dark runs (value < thr) as [start, end) index pairs"""
    dark = profile < thr
    out = []
    i = 0
    n = len(dark)
    while i < n:
        if dark[i]:
            j = i
            while j < n and dark[j]:
                j += 1
            out.append((i, j))
            i = j
        else:
            i += 1
    return out


def edge_positions(profile, step):
    """sub-pixel crossings of 0.5 along a sampled profile (index units * step)"""
    out = []
    for i in range(len(profile) - 1):
        a, b = profile[i], profile[i + 1]
        if (a - 0.5) * (b - 0.5) < 0:
            t = (a - 0.5) / (a - b)
            out.append(((i + t) * step, 'down' if a > b else 'up'))
    return out


def main():
    files = sorted(glob.glob(os.path.join(HERE, 'gif', '*.png')))
    nf = len(files)
    f0 = load(0)
    h, w = f0.shape
    # the cut: the lowest dark row of frame 0 at the centre column band; the horizontal extent of the semicircle
    rows_dark = (f0 < 0.5).sum(axis=1)
    cut_rows = [y for y in range(h) if rows_dark[y] > 0]
    print('frame 0 dark rows', cut_rows[0], '..', cut_rows[-1])
    row = f0[cut_rows[-1] - 2]
    xs = [x for x in range(w) if row[x] < 0.5]
    print('row', cut_rows[-1] - 2, 'dark x', xs[0], '..', xs[-1])
    # vertical edges along the column through the centre, upward from the cut
    best = None
    for cxi in np.arange(248.0, 252.01, 0.25):
        # symmetry: left and right edges on a row just above the cut
        pass
    # centre x from the outer edge at several rows (circle fit on the outer boundary of frame 0)
    pts = []
    for y in range(int(cut_rows[0]) + 2, int(cut_rows[-1]) - 2, 4):
        prof = f0[y]
        e = edge_positions(prof, 1.0)
        if len(e) >= 2:
            pts.append((e[0][0], y + 0.5))
            pts.append((e[-1][0], y + 0.5))
    P = np.array(pts)
    # algebraic circle fit x^2 + y^2 + D x + E y + F = 0
    A = np.c_[P[:, 0], P[:, 1], np.ones(len(P))]
    bvec = -(P[:, 0] ** 2 + P[:, 1] ** 2)
    D, E, F = np.linalg.lstsq(A, bvec, rcond=None)[0]
    cx, cy = -D / 2, -E / 2
    R = math.sqrt(cx * cx + cy * cy - F)
    print('outer circle fit: centre (%.2f, %.2f) R %.2f from %d points' % (cx, cy, R, len(P)))
    # bands along the vertical through the centre, upward (90 deg up = angle -90 on screen)
    step = 0.05
    rr = np.arange(0, R + 6, step)
    prof = bilinear(f0, np.full_like(rr, cx), cy - rr)
    e = edge_positions(prof, step)
    print('edges upward from centre:', ' '.join('%s%.2f' % ('v' if d == 'down' else '^', p) for p, d in e))
    # average over the top half's angles 200..340 deg (screen, clockwise from +x) for robustness
    bands = []
    downs = [p for p, d in e if d == 'down']
    ups = [p for p, d in e if d == 'up']
    # going outward: 'down' = entering dark (inner edge), 'up' = leaving dark (outer edge)
    for i, a in enumerate(downs):
        b = [u for u in ups if u > a]
        if b:
            bands.append((a, b[0]))
    print('bands (inner, outer, width, mid):')
    for i, (a, b) in enumerate(bands):
        print('  %2d  %7.2f %7.2f  %5.2f  %7.2f' % (i, a, b, b - a, (a + b) / 2))
    mids = [(a + b) / 2 for a, b in bands]
    # per frame, per ring: angle of the dark half's middle and its share
    th = np.radians(np.arange(0, 360, 0.25))
    table = []
    for k in range(nf):
        img = load(k)
        rowk = []
        for m in mids:
            v = bilinear(img, cx + m * np.cos(th), cy + m * np.sin(th))
            d = 1.0 - v
            share = float(d.mean())
            ang = math.degrees(math.atan2((d * np.sin(th)).sum(), (d * np.cos(th)).sum()))
            rowk.append((ang, share))
        table.append(rowk)
    # unwrap per ring and fit
    nr = len(mids)
    fits = []
    for i in range(nr):
        a = np.array([table[k][i][0] for k in range(nf)])
        u = np.degrees(np.unwrap(np.radians(a)))
        u = u - u[0]
        t = np.arange(nf) / nf
        # total turn over the loop: extrapolate the last step to frame nf
        total = u[-1] + (u[-1] - u[-2])
        slope, icpt = np.polyfit(t, u, 1)
        resid = u - (slope * t + icpt)
        shares = [table[k][i][1] for k in range(nf)]
        fits.append({'ring': i, 'mid': round(mids[i], 2), 'start_deg': round(float(a[0]), 2), 'turn_deg_per_loop_fit': round(float(slope), 2),
                     'turns_fit': round(float(slope) / 360, 3), 'total_turn_deg': round(float(total), 1), 'resid_max': round(float(np.abs(resid).max()), 2),
                     'share_mean': round(float(np.mean(shares)), 3), 'share_min': round(float(np.min(shares)), 3)})
    for f in fits:
        print(json.dumps(f))
    with open(os.path.join(HERE, 'rings.json'), 'w') as fh:
        json.dump({'centre': [cx, cy], 'R': R, 'bands': bands, 'fits': fits,
                   'angles': [[round(table[k][i][0], 3) for i in range(nr)] for k in range(nf)]}, fh, indent=1)
    print('wrote measure/rings.json')


if __name__ == '__main__':
    sys.exit(main())
