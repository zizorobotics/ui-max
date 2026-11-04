"""Measure the reference poster: colours, band edges along lines (sub-pixel), letter components per block."""
import os
import sys
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))


def load(name):
    return np.asarray(Image.open(os.path.join(here, 'ref', name + '.png')).convert('L'), np.float32) / 255


def edges(line, start, thr=0.5):
    """Sub-pixel crossings of thr along a 1D profile; returns [(pos, 'up'|'down')] (down = into dark)."""
    out = []
    for i in range(len(line) - 1):
        a, b = line[i], line[i + 1]
        if (a - thr) * (b - thr) < 0:
            # pixel centres at i + 0.5: crossing between them
            t = (a - thr) / (a - b)
            out.append((round(start + i + 0.5 + t, 2), 'D' if b < a else 'L'))
    return out


def hline(g, y, x0, x1):
    return edges(g[y, x0:x1], x0)


def vline(g, x, y0, y1):
    return edges(g[y0:y1, x], y0)


def components(mask):
    """4-connected components: list of (x0, y0, x1, y1, area) with x1/y1 exclusive."""
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    out = []
    n = 0
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not lab[y, x]:
                n += 1
                stack = [(y, x)]
                lab[y, x] = n
                xs, ys = [], []
                while stack:
                    cy, cx = stack.pop()
                    xs.append(cx); ys.append(cy)
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = n
                            stack.append((ny, nx))
                out.append((min(xs), min(ys), max(xs) + 1, max(ys) + 1, len(xs)))
    return out


def ink_box(g, box, light=True, thr=0.5):
    """Sub-pixel ink box of light (or dark) pixels inside box: coverage-weighted extents."""
    x0, y0, x1, y1 = box
    c = g[y0:y1, x0:x1]
    cov = np.clip((c - 0.06) / (0.94 - 0.06), 0, 1) if light else np.clip((0.94 - c) / (0.94 - 0.06), 0, 1)
    cols = cov.max(axis=0)
    rows = cov.max(axis=1)
    xs = np.nonzero(cols > 0.02)[0]
    ys = np.nonzero(rows > 0.02)[0]
    # partial edge pixels count by their coverage
    lx = x0 + xs[0] + (1 - cols[xs[0]])
    rx = x0 + xs[-1] + cols[xs[-1]]
    ty = y0 + ys[0] + (1 - rows[ys[0]])
    by = y0 + ys[-1] + rows[ys[-1]]
    return [round(lx, 1), round(ty, 1), round(rx, 1), round(by, 1)]


if __name__ == '__main__':
    what = sys.argv[1]
    g = load('f00')
    if what == 'colours':
        im = np.asarray(Image.open(os.path.join(here, 'ref', 'f00.png')).convert('RGB'))
        vals, counts = np.unique(im.reshape(-1, 3), axis=0, return_counts=True)
        order = np.argsort(-counts)[:8]
        for k in order:
            print(vals[k], counts[k])
    elif what == 'hexbox':
        for f in ('f02', 'f03', 'f04', 'f05', 'f00'):
            a = load(f)
            sub = a[260:530, 300:580]
            ys, xs = np.nonzero(sub < 0.5)
            print(f, 'dark bbox x', 300 + xs.min(), 300 + xs.max() + 1, 'y', 260 + ys.min(), 260 + ys.max() + 1,
                  'centre', (600 + xs.min() + xs.max() + 1) / 2, (520 + ys.min() + ys.max() + 1) / 2)
    elif what == 'line':
        # line h|v pos a b [frame]
        f = sys.argv[6] if len(sys.argv) > 6 else 'f00'
        a = load(f)
        kind, pos, s0, s1 = sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
        e = hline(a, pos, s0, s1) if kind == 'h' else vline(a, pos, s0, s1)
        print(' '.join(f'{p}{d}' for p, d in e))
    elif what == 'hexframes':
        # outer edges of the turned hexagon per frame, along the row and column through its dark bbox centre
        for f in ('f02', 'f03', 'f04', 'f05'):
            a = load(f)
            sub = a[260:530, 300:580]
            ys, xs = np.nonzero(sub < 0.5)
            cx, cy = 300 + (xs.min() + xs.max() + 1) // 2, 260 + (ys.min() + ys.max() + 1) // 2
            h = hline(a, cy, 305, 580)
            v = vline(a, cx, 262, 528)
            print(f, 'row', cy, 'outer x', h[0][0], h[-1][0], 'mid', round((h[0][0] + h[-1][0]) / 2, 2),
                  '| col', cx, 'outer y', v[0][0], v[-1][0], 'mid', round((v[0][0] + v[-1][0]) / 2, 2))
            print('   row edges', ' '.join(f'{p}{d}' for p, d in h[:4]), '...', ' '.join(f'{p}{d}' for p, d in h[-4:]))
            print('   col edges', ' '.join(f'{p}{d}' for p, d in v[:4]), '...', ' '.join(f'{p}{d}' for p, d in v[-4:]))
    elif what == 'ours':
        # ink boxes in our render (frame 49) for the same regions as the reference: is the box fit biased?
        o = np.asarray(Image.open(os.path.join(here, '..', 'renders', 'frame_049.png')).convert('L'), np.float32) / 255
        for name, b, light in (('K-grid', (329, 523, 353, 553), True), ('E-grid', (380, 523, 400, 553), True),
                               ('U-funnel', (148, 424, 220, 530), True), ('one', (214, 125, 229, 155), False),
                               ('two', (437, 115, 520, 230), False), ('N-funnel', (167, 550, 201, 600), True)):
            print(name, 'ref', ink_box(g, b, light), 'ours', ink_box(o, b, light))
    elif what == 'comps':
        # comps x0 y0 x1 y1 [light|dark] [minarea] [frame]
        x0, y0, x1, y1 = map(int, sys.argv[2:6])
        light = (sys.argv[6] if len(sys.argv) > 6 else 'light') == 'light'
        mina = int(sys.argv[7]) if len(sys.argv) > 7 else 4
        f = sys.argv[8] if len(sys.argv) > 8 else 'f00'
        a = load(f)
        sub = a[y0:y1, x0:x1]
        mask = sub > 0.5 if light else sub < 0.5
        cs = [c for c in components(mask) if c[4] >= mina]
        cs.sort(key=lambda c: (c[1] // 8, c[0]))
        for c in cs:
            b = (x0 + c[0], y0 + c[1], x0 + c[2], y0 + c[3])
            print('box', b, 'area', c[4], 'ink', ink_box(a, (b[0] - 1, b[1] - 1, b[2] + 1, b[3] + 1), light))
