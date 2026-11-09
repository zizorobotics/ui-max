"""Side by side, contrast stretched the same way: the reference and our render, a crop at 3x.
Run: python sketches/xerox-print/1240484-gratitude/measure/side.py x0 y0 x1 y1 out.png
"""
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'analogue-glitch',
                   '1240484-gratitude-agnes-martin-2001-jpg', 'original.jpg')
OURS = os.path.join(HERE, '..', 'renders', 'frame_000.png')
x0, y0, x1, y1 = (int(v) for v in sys.argv[1:5])
out = sys.argv[5]
k = 3
tiles = []
for path in (REF, OURS):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float64)[y0:y1, x0:x1]
    lo, hi = np.percentile(a, 1), np.percentile(a, 99)
    s = np.clip((a - lo) / max(hi - lo, 1e-6), 0, 1) * 255
    tiles.append(Image.fromarray(s.astype(np.uint8)).resize(((x1 - x0) * k, (y1 - y0) * k), Image.NEAREST))
w, h = tiles[0].size
sheet = Image.new('RGB', (w * 2 + 8, h), (0, 0, 0))
sheet.paste(tiles[0], (0, 0))
sheet.paste(tiles[1], (w + 8, 0))
sheet.save(os.path.join(HERE, out))
