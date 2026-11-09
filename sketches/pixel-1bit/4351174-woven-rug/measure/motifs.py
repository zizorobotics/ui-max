"""Find the rug's structure band by band: for each column band, which transform carries the top half onto the bottom
(a mirror about row c, or a move down by dy), and which vertical periods repeat inside the band (copies).

usage: python motifs.py
"""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent

BANDS = {  # art columns, inclusive (from the art picture: left border, figures 1, checker pyramids, arrows + figures 2, arches)
    'border': (19, 59), 'figures1': (60, 132), 'pyramids': (133, 234), 'figures2': (235, 330), 'arches': (331, 394),
}


def main():
    art = np.load(HERE / 'art.npy').astype(np.int8)
    fold = json.loads((HERE / 'fold.json').read_text())
    x0r, y0r, x1r, y1r = fold['rug_box']
    out = {}
    for name, (a, b) in BANDS.items():
        band = art[:, a:b + 1]
        res = {}
        # mirrors: rows y and 2c - y, over the rug's rows
        best_m = None
        for c2 in range(2 * 212, 2 * 227 + 1):
            c = c2 / 2
            ys = np.arange(y0r, int(np.ceil(c)))
            ms = (2 * c - ys).astype(int)
            ok = (ms <= y1r) & (ms > ys)
            if not ok.any():
                continue
            d = int((band[ys[ok]] != band[ms[ok]]).sum())
            if best_m is None or d < best_m[1]:
                best_m = (c, d, int(ok.sum() * band.shape[1]))
        res['mirror'] = {'axis': best_m[0], 'differ': best_m[1], 'compared': best_m[2]}
        # moves: top half rows y -> y + dy
        best_t = None
        for dy in range(150, 260):
            ys = np.arange(y0r, 219)
            ok = ys + dy <= y1r
            d = int((band[ys[ok]] != band[ys[ok] + dy]).sum())
            if best_t is None or d < best_t[1]:
                best_t = (dy, d, int(ok.sum() * band.shape[1]))
        res['move'] = {'dy': best_t[0], 'differ': best_t[1], 'compared': best_t[2]}
        # periods inside the band: art[y] == art[y + P] over the rug rows
        per = []
        for P in range(20, 200):
            ys = np.arange(y0r, y1r + 1 - P)
            d = (band[ys] != band[ys + P]).sum(axis=1)
            exact_rows = int((d == 0).sum())
            per.append((P, exact_rows, int(d.sum())))
        per.sort(key=lambda t: -t[1])
        res['periods_top'] = [{'P': p, 'exact_rows': e, 'differ': d} for p, e, d in per[:4]]
        out[name] = res
    print(json.dumps(out, indent=1))
    (HERE / 'motifs.json').write_text(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
