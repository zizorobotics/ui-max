"""Measure each ring's horizontal sway on the row through the centre, in the reference gif and in our renders.

noir-line-1, 2026-11-08. CPU only. Run from the repo root:
    python sketches/line-geometry/841677-ring-wave/measure_rings.py
Prints, per ring (0 = innermost), the fitted centre drift dx, amplitude A and lag (cycles) of
    x_centre(k) - CX = dx + A * cos(2 pi (k / N - lag))
for the reference and for our capture, so the per tables can be checked ring by ring. Rings are read from the inside
out on each side of the centre (runs above half brightness, sub-pixel edges); the outermost run on each side is the rim
band, whose OUTER edge belongs to the last ring (its centre = outer edge -/+ (r + w / 2)).
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', '1-bit-animations', '841677-tumblr-n6gczru3bx1qzjpcto1-500-gif', 'original.gif')
ROW = int(sys.argv[1]) if len(sys.argv) > 1 else 249    # the pixel row (249: through the centre, y 249.5)
LEVEL = 0.5

doc = json.load(open(os.path.join(HERE, 'piece.json'), encoding='utf-8'))
gen = doc['systems']['rings']['generate'][0]
CX = gen['center'][0]
RADII = gen['radii']
NR = len(RADII)


def runs(row):
    """Runs above LEVEL along a row of 0..1 values: [(start, end)] with sub-pixel edges (pixel centres at +0.5)."""
    out = []
    start = None
    for x in range(len(row) - 1):
        a, b = row[x], row[x + 1]
        if a < LEVEL <= b:
            start = x + 0.5 + (LEVEL - a) / (b - a)
        elif a >= LEVEL > b and start is not None:
            out.append((start, x + 0.5 + (a - LEVEL) / (a - b)))
            start = None
    return out


def frames_ref():
    im = Image.open(REF)
    k = 0
    while True:
        try:
            im.seek(k)
        except EOFError:
            return
        yield np.asarray(im.convert('L'), dtype=np.float64)[ROW] / 255.0
        k += 1


def frames_ours():
    rd = os.path.join(HERE, 'renders')
    names = sorted(n for n in os.listdir(rd) if n.startswith('frame_') and n.endswith('.png'))
    for n in names:
        yield np.asarray(Image.open(os.path.join(rd, n)).convert('L'), dtype=np.float64)[ROW] / 255.0


def centres(rows):
    """Per frame: {ring index: x centre} for every ring resolved on both sides, and the last ring from the rim band."""
    out = []
    for row in rows:
        rs = runs(row)
        left = sorted([r for r in rs if (r[0] + r[1]) / 2 < CX], key=lambda r: -r[1])   # centre outward
        right = sorted([r for r in rs if (r[0] + r[1]) / 2 > CX], key=lambda r: r[0])
        got = {}
        h = abs(ROW + 0.5 - 249.5)
        first = next(i for i, r in enumerate(RADII) if r > h + 2)   # the innermost ring this row crosses
        n = min(len(left), len(right))
        full = n == NR - first
        for i in range(n if full else n - 1):
            got[first + i] = ((left[i][0] + left[i][1]) / 2 + (right[i][0] + right[i][1]) / 2) / 2
        # the rim band's outer edges belong to the last ring: centre = mean of the two outer edges
        got['rim'] = (left[-1][0] + right[-1][1]) / 2
        got['_n'] = (len(left), len(right))
        out.append(got)
    return out


def fit(ks, xs, N):
    ks = np.asarray(ks, dtype=np.float64)
    xs = np.asarray(xs, dtype=np.float64)
    A = np.stack([np.ones_like(ks), np.cos(2 * np.pi * ks / N), np.sin(2 * np.pi * ks / N)], 1)
    c, *_ = np.linalg.lstsq(A, xs, rcond=None)
    amp = math.hypot(c[1], c[2])
    lag = (math.atan2(c[2], c[1]) / (2 * math.pi)) % 1
    res = xs - A @ c
    return c[0], amp, lag, float(np.sqrt(np.mean(res ** 2))), len(ks)


def report(name, cs):
    N = len(cs)
    print(f'{name}: {N} frames, runs per side (left, right) by frame: ' + ' '.join(f'{c["_n"][0]}/{c["_n"][1]}' for c in cs))
    keys = list(range(NR)) + ['rim']
    rows = {}
    for key in keys:
        ks = [k for k, c in enumerate(cs) if key in c]
        if len(ks) < 8:
            continue
        xs = [cs[k][key] - CX for k in ks]
        dx, amp, lag, rms, n = fit(ks, xs, N)
        rows[key] = (dx, amp, lag, rms, n)
        print(f'  ring {key!s:>4}: dx {dx:6.2f}  A {amp:5.2f}  lag {lag:6.4f}  rms {rms:4.2f}  frames {n}')
    return rows


if __name__ == '__main__':
    ref = report('reference', centres(frames_ref()))
    ours = report('ours', centres(frames_ours()))
    print('rim (last ring) series, reference vs ours, x centre - CX per frame:')
    cr = centres(frames_ref())
    co = centres(frames_ours())
    print('  ref  ' + ' '.join(f'{c["rim"] - CX:5.1f}' for c in cr))
    print('  ours ' + ' '.join(f'{c["rim"] - CX:5.1f}' for c in co))
