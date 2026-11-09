"""The picture's edges (the dark gap round the canvas) and the stripe's and squares' edges, to sub-pixel.
Run: python sketches/xerox-print/1240485-two-squares/measure/edges.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'analogue-glitch',
                   '1240485-agnes-martin-jpg', 'original.jpg')
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
g = img.mean(axis=2)
H, W = g.shape


def darkest(profile, offset):
    i = int(np.argmin(profile))
    if 0 < i < len(profile) - 1:
        a, b, c = profile[i - 1], profile[i], profile[i + 1]
        den = a - 2 * b + c
        sub = 0.5 * (a - c) / den if den != 0 else 0.0
    else:
        sub = 0.0
    return offset + i + sub, profile[i]


print('TOP edge: dark line y at x')
for x in (10, 60, 120, 200, 280, 340, 390):
    y, v = darkest(g[0:6, x - 2:x + 3].mean(axis=1), 0)
    print(f'  x {x}: y {y:.2f} (grey {v:.0f})   rows 0..5: ' + ' '.join(f'{t:.0f}' for t in g[0:6, x]))
print('BOTTOM edge: dark line y at x')
for x in (10, 60, 120, 200, 280, 340, 390):
    y, v = darkest(g[H - 6:H, x - 2:x + 3].mean(axis=1), H - 6)
    print(f'  x {x}: y {y:.2f} (grey {v:.0f})   rows {H - 6}..{H - 1}: ' + ' '.join(f'{t:.0f}' for t in g[H - 6:H, x]))
print('LEFT edge: dark line x at y')
for y in (10, 25, 45, 60, 120, 200, 280, 340, 390):
    x, v = darkest(g[y - 2:y + 3, 0:6].mean(axis=0), 0)
    print(f'  y {y}: x {x:.2f} (grey {v:.0f})   cols 0..5: ' + ' '.join(f'{t:.0f}' for t in g[y, 0:6]))
print('RIGHT edge: dark line x at y')
for y in (10, 25, 45, 60, 120, 200, 280, 340, 390):
    x, v = darkest(g[y - 2:y + 3, W - 6:W].mean(axis=0), W - 6)
    print(f'  y {y}: x {x:.2f} (grey {v:.0f})   cols {W - 6}..{W - 1}: ' + ' '.join(f'{t:.0f}' for t in g[y, W - 6:W]))


def crossing(profile, offset, level):
    """sub-pixel positions where the profile crosses level"""
    out = []
    for i in range(len(profile) - 1):
        a, b = profile[i], profile[i + 1]
        if (a - level) * (b - level) < 0:
            out.append(offset + i + (level - a) / (b - a) + 0.5)
    return out


print('STRIPE edges (rows, half way between neighbours) at x')
for x in (20, 100, 200, 300, 380):
    p = g[28:60, x - 3:x + 4].mean(axis=1)
    top_level = (p[3] + p[12]) / 2
    bot_level = (p[12] + p[30]) / 2
    up = [c for c in crossing(p, 28, top_level) if c < 44]
    dn = [c for c in crossing(p, 28, bot_level) if c > 44]
    print(f'  x {x}: top {up} bottom {dn}  (cream {p[3]:.0f}, stripe {p[12]:.0f}, field {p[30]:.0f})')
print('SQUARES edges (half way between the black and the field next to it)')
for name, (cx, cy) in {'top-left': (62, 104), 'bottom-right': (328, 328)}.items():
    for along in (-20, 0, 20):
        row = g[cy + along - 1:cy + along + 2, cx - 50:cx + 50].mean(axis=0)
        col = g[cy - 50:cy + 50, cx + along - 1:cx + along + 2].mean(axis=1)
        lvl_l = (row[2] + row[50]) / 2
        lvl_r = (row[97] + row[50]) / 2
        lvl_t = (col[2] + col[50]) / 2
        lvl_b = (col[97] + col[50]) / 2
        xl = [c for c in crossing(row, cx - 50, lvl_l) if c < cx]
        xr = [c for c in crossing(row, cx - 50, lvl_r) if c > cx]
        yt = [c for c in crossing(col, cy - 50, lvl_t) if c < cy]
        yb = [c for c in crossing(col, cy - 50, lvl_b) if c > cy]
        print(f'  {name} at {along:+d}: left {np.round(xl, 2)} right {np.round(xr, 2)} top {np.round(yt, 2)} bottom {np.round(yb, 2)}')
