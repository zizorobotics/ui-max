"""Threshold SCOOPEX's letter faces (the cream, pink and white entries of its 16 colours) into faces.png (white on black,
full frame), and measure per column how tall the teal walls stand above the faces.
    python sketches/chrome-logo/32412051-scoopex/measure/faces.py
"""
import json
import numpy as np
from PIL import Image

SRC = 'collection/arena/demoscene-logos/32412051-amber-v-png/original.png'
OUT = 'sketches/chrome-logo/32412051-scoopex/faces.png'
img = np.asarray(Image.open(SRC).convert('RGB')).astype(int)
H, W, _ = img.shape
code = img[..., 0] * 65536 + img[..., 1] * 256 + img[..., 2]
hexv = lambda h: int(h[1:], 16)
FACE = ['#f0f0f0', '#e8e2cb', '#f0d4b7', '#e7c8b7', '#dcb7af', '#d5acac']
WALL = ['#c7b9c5', '#8f9e9b', '#7d8a82', '#69746d', '#43635e', '#21574d', '#1d4b46', '#223a36', '#0c2926']
face = np.isin(code, [hexv(h) for h in FACE])
wall = np.isin(code, [hexv(h) for h in WALL])
# the signature (a small M. bottom right) is not a face
face[350:, 680:] = False
wall[350:, 680:] = False
# close single-pixel holes the checker dither leaves where a wall colour sits inside a face (4 face neighbours)
n4 = np.zeros_like(face, dtype=int)
n4[1:] += face[:-1]; n4[:-1] += face[1:]; n4[:, 1:] += face[:, :-1]; n4[:, :-1] += face[:, 1:]
face = face | (~face & (n4 >= 3))
Image.fromarray((face * 255).astype(np.uint8)).save(OUT)
ys, xs = np.nonzero(face)
print('faces', int(face.sum()), 'px; box', xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
# per 20 px column band: the face's top row and the wall's top row above it
bands = []
for x0 in range(0, W, 20):
    f = face[:, x0:x0 + 20].any(1)
    w = (wall | face)[:, x0:x0 + 20].any(1)
    if not f.any():
        continue
    ftop = int(np.argmax(f)); fbot = int(H - np.argmax(f[::-1]))
    wtop = int(np.argmax(w)); wbot = int(H - np.argmax(w[::-1]))
    bands.append({'x': x0, 'face': [ftop, fbot], 'all': [wtop, wbot], 'wall_above': ftop - wtop, 'wall_below': wbot - fbot})
print(json.dumps(bands))
print('walls', int(wall.sum()), 'px')
