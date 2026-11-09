"""Brown and blue tiles along lines of the board plane: where the colour flips is a seam, so the seams' spacing in the
plane (camera.py's u, v) gives the tile size and count.
    python sketches/chrome-logo/32412096-ice-board/measure/tiles.py
"""
import json
import numpy as np
from PIL import Image

cam = json.load(open('sketches/chrome-logo/32412096-ice-board/measure/camera.json'))
img = np.asarray(Image.open('collection/arena/demoscene-logos/32412096-kane-png/original.png').convert('RGB')).astype(float)
H, W = img.shape[:2]
f = cam['f']
u, v, n = (np.array(cam[k]) for k in ('u', 'v', 'n'))
HCAM = 10.0


def to_px(a, b):
    P = a * u + b * v - HCAM * n
    return np.array([W / 2 + f * P[0] / -P[2], H / 2 - f * P[1] / -P[2]])


def kind(px):
    x, y = int(px[0]), int(px[1])
    if not (0 <= x < W and 0 <= y < H):
        return '.'
    r, g, b = img[max(0, y - 1):y + 2, max(0, x - 1):x + 2].reshape(-1, 3).mean(0)
    if r > b + 18:
        return 'b'      # brown granite
    if b > r + 12:
        return 'm'      # blue marble (or ice)
    return '?'


def run(label, pts):
    s = ''.join(kind(to_px(a, b)) for a, b in pts)
    print(label, s)


us = np.arange(-7.0, 36.5, 0.4)
vs = np.arange(-36.0, -0.2, 0.4)
print('u from', us[0], 'step 0.4 ->')
for vv in (-34.5, -32, -29, -26, -22, -18, -14, -10, -6, -3, -1.5):
    run(f'v={vv:6.1f}', [(a, vv) for a in us])
print('v from', vs[0], 'step 0.4 ->')
for uu in (-6, -3, 0, 4, 8, 12, 16, 20, 25, 30, 35):
    run(f'u={uu:6.1f}', [(uu, b) for b in vs])
