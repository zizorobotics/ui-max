"""The reference's exact colours on its 2 px grid, with counts, lightness and where they sit (bbox).
    python sketches/chrome-logo/32412053-salmon-seal/measure/palette.py
"""
import numpy as np
from PIL import Image
import colorsys

img = np.asarray(Image.open('collection/arena/demoscene-logos/32412053-95-12-png/original.png').convert('RGB'))
print('size', img.shape[1], img.shape[0])
g = img[::2, ::2]
cols, inv, counts = np.unique(g.reshape(-1, 3), axis=0, return_inverse=True, return_counts=True)
inv = inv.reshape(g.shape[:2])
rows = []
for i, (c, k) in enumerate(zip(cols, counts)):
    h, l, s = colorsys.rgb_to_hls(*(c / 255.0))
    ys, xs = np.nonzero(inv == i)
    rows.append((round(h * 360), l, s, '#%02x%02x%02x' % tuple(c), k, (xs.min() * 2, ys.min() * 2, xs.max() * 2, ys.max() * 2)))
rows.sort(key=lambda r: (r[1]))
for h, l, s, hx, k, bb in rows:
    print(f'{hx}  hue {h:3d}  L {l:.2f}  S {s:.2f}  count {k:6d}  bbox {bb}')
print(len(rows), 'colours')
# is the grid 2 px? compare odd and even columns
print('2px grid check: odd==even columns share', float((img[:, 0::2] == img[:, 1::2]).all(-1).mean()), 'rows', float((img[0::2] == img[1::2]).all(-1).mean()))
