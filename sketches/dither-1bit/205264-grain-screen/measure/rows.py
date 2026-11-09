"""Row profiles of arena-205264 frame 0: raw values, run lengths of black and white, line count per row.

python sketches/dither-1bit/205264-grain-screen/measure/rows.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def load(k):
    return np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.int32)


def runs(row, thr=128):
    b = row < thr
    out = []
    start = 0
    for x in range(1, len(b) + 1):
        if x == len(b) or b[x] != b[start]:
            out.append(('k' if b[start] else 'w', x - start))
            start = x
    return out


def main():
    a = load(0)
    print('row 250, x 200..259:', list(a[250, 200:260]))
    r = runs(a[250])
    blacks = [n for c, n in r if c == 'k']
    whites = [n for c, n in r if c == 'w']
    print('row 250 runs: black count', len(blacks), 'mean', round(np.mean(blacks), 2), 'white count', len(whites), 'mean', round(np.mean(whites), 2))
    counts = []
    for y in range(0, 500, 25):
        rr = runs(a[y])
        nb = sum(1 for c, n in rr if c == 'k')
        counts.append(nb)
    print('black runs per row (every 25th row):', counts)
    hist = {}
    for y in range(500):
        for c, n in runs(a[y]):
            hist[(c, n)] = hist.get((c, n), 0) + 1
    print('black run lengths', sorted([(n, v) for (c, n), v in hist.items() if c == 'k'])[:14])
    print('white run lengths', sorted([(n, v) for (c, n), v in hist.items() if c == 'w'])[:14])


if __name__ == '__main__':
    main()
