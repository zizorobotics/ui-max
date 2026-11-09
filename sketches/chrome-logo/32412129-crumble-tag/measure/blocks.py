"""The band's square blocks: the grid (size and phase) from where the band colour's edges fall, then the occupancy of
every cell (band or black), printed as rows and saved as blocks.json; and the lighter strip's rows.
    python sketches/chrome-logo/32412129-crumble-tag/measure/blocks.py
"""
import json
import numpy as np
from PIL import Image

img = np.asarray(Image.open('collection/arena/demoscene-logos/32412129-nose-png/original.png').convert('RGB')).astype(int)
H, W = img.shape[:2]
black = (img == 0).all(-1)
bandc = (img == np.array([0x0c, 0x22, 0x33])).all(-1)
strip = (img == np.array([0x18, 0x38, 0x4c])).all(-1)
# edges between black and band, horizontally and vertically
ex = np.nonzero(((black[:, 1:] & bandc[:, :-1]) | (bandc[:, 1:] & black[:, :-1])).sum(0))[0] + 1
ey = np.nonzero(((black[1:] & bandc[:-1]) | (bandc[1:] & black[:-1])).sum(1))[0] + 1
print('x edges', ex.tolist())
print('y edges', ey.tolist())
best = None
for size in range(16, 49, 2):
    for ph in range(0, size, 2):
        sx = ((ex - ph) % size == 0).mean(); sy = ((ey - ph) % size == 0).mean()
        for phy in range(0, size, 2):
            sy = ((ey - phy) % size == 0).mean()
            sc = sx + sy
            if best is None or sc > best[0]:
                best = (sc, size, ph, phy)
print('grid score %.3f size %d phase x %d y %d' % best)
_, S, PX, PY = best
# occupancy: a cell is 'band' when most of it is the band colour or anything not black (letters sit on the band)
cells = []
y0 = PY - S if PY > 0 else 0
for cy in range(PY - S, H, S):
    row = ''
    for cx in range(PX - S, W, S):
        a, b = max(cy, 0), min(cy + S, H)
        c, d = max(cx, 0), min(cx + S, W)
        if b <= a or d <= c:
            row += ' '
            continue
        blk = black[a:b, c:d].mean()
        row += '#' if blk < 0.5 else '.'
    cells.append(row)
for r in cells:
    print(r)
ys = np.nonzero(strip.any(1))[0]
print('strip rows', ys.min(), ys.max(), 'share in rows 336-362:', float(strip[336:364].mean()))
json.dump({'size': int(S), 'phase': [int(PX), int(PY)], 'origin': [int(PX - S), int(PY - S)], 'rows': cells}, open('sketches/chrome-logo/32412129-crumble-tag/measure/blocks.json', 'w'), indent=1)
