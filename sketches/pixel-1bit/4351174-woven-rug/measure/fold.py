"""Structure tests on the art grid (art.npy from resample.py, 1 = white):
- the rug's box: the black area inside the white margin;
- the fold: for every candidate row axis c (whole or half rows), how many art pixels differ between row y and row 2c - y
  inside the rug; the best axis and where its mismatches are;
- the same for a vertical axis (to be sure there is none).

usage: python fold.py
"""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent


def box_of_rug(art):
    black = art == 0
    rows = np.nonzero(black.mean(axis=1) > 0.3)[0]
    cols = np.nonzero(black.mean(axis=0) > 0.3)[0]
    return int(cols[0]), int(rows[0]), int(cols[-1]), int(rows[-1])


def fold_scores(a, axis_lo, axis_hi):
    """a: rows x cols; returns [(c, mismatches, compared)] for row axes c in half steps."""
    n = a.shape[0]
    out = []
    for c2 in range(int(axis_lo * 2), int(axis_hi * 2) + 1):
        c = c2 / 2.0
        ys = np.arange(n)
        ms = (2 * c - ys)
        ok = (ms >= 0) & (ms < n) & (ys < ms)
        ys = ys[ok]
        ms = ms[ok].astype(int)
        if not len(ys):
            continue
        diff = int((a[ys] != a[ms]).sum())
        out.append((c, diff, int(len(ys) * a.shape[1])))
    return out


def main():
    art = np.load(HERE / 'art.npy')
    ny, nx = art.shape
    x0, y0, x1, y1 = box_of_rug(art)
    rug = art[y0:y1 + 1, x0:x1 + 1]
    res = {'art_size': [nx, ny], 'rug_box': [x0, y0, x1, y1], 'rug_size': [x1 - x0 + 1, y1 - y0 + 1]}
    sc = fold_scores(art[:, x0:x1 + 1], (y0 + y1) / 2 - 8, (y0 + y1) / 2 + 8)
    best = min(sc, key=lambda t: t[1] / max(1, t[2]))
    res['fold_rows'] = [{'axis': c, 'differ': d, 'compared': n} for c, d, n in sc]
    res['fold_best'] = {'axis': best[0], 'differ': best[1], 'compared': best[2]}
    # where the best fold breaks: per row band of the top half, the count of mismatches
    c = best[0]
    ys = np.arange(ny)
    ms = (2 * c - ys)
    ok = (ms >= 0) & (ms < ny) & (ys < ms)
    top = ys[ok]
    mis = (art[top, :] != art[ms[ok].astype(int), :])
    rows = mis.sum(axis=1)
    cols = mis.sum(axis=0)
    res['fold_break_rows'] = {int(y): int(r) for y, r in zip(top, rows) if r}
    res['fold_break_cols'] = {int(x): int(r) for x, r in enumerate(cols) if r}
    sv = fold_scores(art.T[:, y0:y1 + 1], x0 + 20, x1 - 20)
    bv = min(sv, key=lambda t: t[1] / max(1, t[2]))
    res['vertical_best'] = {'axis': bv[0], 'differ': bv[1], 'compared': bv[2]}
    print(json.dumps({k: v for k, v in res.items() if k != 'fold_rows'}, indent=1))
    (HERE / 'fold.json').write_text(json.dumps(res, indent=1))


if __name__ == '__main__':
    main()
