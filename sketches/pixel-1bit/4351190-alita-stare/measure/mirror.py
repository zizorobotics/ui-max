"""Does the face fold? For every mirror column c (whole and half cells) the share of white cells whose mirror image is
also white, over the overlapping columns, per band of rows; the best axes first.
usage: python mirror.py <measure dir> [--bands 0-30,30-60,60-100] (pixel-craft-2, 2026-11-09)"""
import json
import sys
from pathlib import Path

import numpy as np

D = Path(sys.argv[1])
art = np.load(D / 'art.npy').astype(bool)
ny, nx = art.shape
bands = [(0, ny)]
if '--bands' in sys.argv:
    bands = [tuple(int(v) for v in b.split('-')) for b in sys.argv[sys.argv.index('--bands') + 1].split(',')]
out = {}
for y0, y1 in bands:
    rows = art[y0:y1]
    res = []
    for c2 in range(40, 2 * nx - 40):        # c = c2 / 2
        c = c2 / 2
        xs = np.arange(nx)
        m = (2 * c - xs).astype(int)
        ok = (m >= 0) & (m < nx) & (2 * c - xs == m)
        if ok.sum() < nx // 3:
            continue
        a = rows[:, xs[ok]]
        b = rows[:, m[ok]]
        white = a.sum()
        if white == 0:
            continue
        res.append({'axis': c, 'white_agree': round(float((a & b).sum() / white), 3), 'all_agree': round(float((a == b).mean()), 3)})
    res.sort(key=lambda r: -r['white_agree'])
    out[f'{y0}-{y1}'] = res[:4]
print(json.dumps(out, indent=1))
