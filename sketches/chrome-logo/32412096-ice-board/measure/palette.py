"""The reference's exact colours on its 2 px grid, with counts and lightness, sorted by hue family.
    python sketches/chrome-logo/32412096-ice-board/measure/palette.py
"""
import numpy as np
from PIL import Image
import colorsys

img = np.asarray(Image.open('collection/arena/demoscene-logos/32412096-kane-png/original.png').convert('RGB'))[::2, ::2]
cols, counts = np.unique(img.reshape(-1, 3), axis=0, return_counts=True)
rows = []
for c, k in zip(cols, counts):
    h, l, s = colorsys.rgb_to_hls(*(c / 255.0))
    rows.append((round(h * 360), l, s, '#%02x%02x%02x' % tuple(c), k))
rows.sort(key=lambda r: (r[0] // 30, r[1]))
total = counts.sum()
for h, l, s, hx, k in rows:
    print(f'{hx}  hue {h:3d}  L {l:.2f}  S {s:.2f}  share {k / total:.4f}')
print(len(rows), 'colours')
