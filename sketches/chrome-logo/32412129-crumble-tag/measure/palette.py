"""The reference's exact colours (2 px grid check), with counts, lightness and bbox.
    python sketches/chrome-logo/32412129-crumble-tag/measure/palette.py
"""
import numpy as np
from PIL import Image
import colorsys

img = np.asarray(Image.open('collection/arena/demoscene-logos/32412129-nose-png/original.png').convert('RGB'))
print('size', img.shape[1], img.shape[0])
print('2px grid: cols', float((img[:, 0::2] == img[:, 1::2]).all(-1).mean()), 'rows', float((img[0::2] == img[1::2]).all(-1).mean()))
cols, inv, counts = np.unique(img.reshape(-1, 3), axis=0, return_inverse=True, return_counts=True)
inv = inv.reshape(img.shape[:2])
rows = []
for i, (c, k) in enumerate(zip(cols, counts)):
    h, l, s = colorsys.rgb_to_hls(*(c / 255.0))
    ys, xs = np.nonzero(inv == i)
    rows.append((l, '#%02x%02x%02x' % tuple(c), round(h * 360), s, k, (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))))
rows.sort()
for l, hx, h, s, k, bb in rows:
    print(f'{hx}  hue {h:3d}  L {l:.2f}  S {s:.2f}  count {k:7d}  bbox {bb}')
print(len(rows), 'colours')
