"""Which shrink made the posted picture? The cells (measure/art.npy) exported at a whole factor k by nearest, then
resized to the reference's size by PIL's filters (box, bilinear = a tent, hamming, bicubic = Keys a -0.5, lanczos 3),
in display values; each against the reference: mean absolute luma error, the share of pixels off by more than 0.1,
and the edge ramp width (10-90 % of every black-white step along rows, median, in px).
usage: python shrink_test.py <piece folder> (pixel-craft-2, 2026-11-09)"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

piece = Path(sys.argv[1]).resolve()
ROOT = next(p for p in [piece, *piece.parents] if (p / 'collection' / 'manifest.json').exists())
g = json.loads((piece / 'measure' / 'grid.json').read_text(encoding='utf-8'))
ref_img = Image.open(ROOT / g['ref']).convert('L')
W, H = ref_img.size
ref = np.asarray(ref_img).astype(np.float64) / 255
art = np.load(piece / 'measure' / 'art.npy')


def ramp_width(L):
    """median 10-90 % width of the transitions along rows, by linear interpolation of the crossings"""
    widths = []
    for row in L[::3]:
        i = 0
        n = len(row)
        while i < n - 1:
            if (row[i] < 0.1 and row[i + 1] >= 0.1) or (row[i] > 0.9 and row[i + 1] <= 0.9):
                rising = row[i] < 0.1
                j = i + 1
                while j < n and j - i < 12 and ((row[j] < 0.9) if rising else (row[j] > 0.1)):
                    j += 1
                if j < n and j - i < 12:
                    a0, a1 = (0.1, 0.9) if rising else (0.9, 0.1)
                    x0 = i + (a0 - row[i]) / (row[i + 1] - row[i] + 1e-9)
                    x1 = j - 1 + (a1 - row[j - 1]) / (row[j] - row[j - 1] + 1e-9)
                    widths.append(abs(x1 - x0))
                i = j
            else:
                i += 1
    return round(float(np.median(widths)), 3) if widths else None


res = []
filters = {'box': Image.BOX, 'bilinear': Image.BILINEAR, 'hamming': Image.HAMMING, 'bicubic': Image.BICUBIC, 'lanczos': Image.LANCZOS}
for k in (5, 10, 20):
    big = Image.fromarray((art * 255).astype(np.uint8)).resize((art.shape[1] * k, art.shape[0] * k), Image.NEAREST)
    for name, f in filters.items():
        out = np.asarray(big.resize((W, H), f)).astype(np.float64) / 255
        d = np.abs(out - ref)
        res.append({'k': k, 'filter': name, 'mae': round(float(d.mean()), 5), 'off_0.1': round(float((d > 0.1).mean()), 5),
                    'ramp': ramp_width(out)})
res.sort(key=lambda r: r['mae'])
cap = piece / 'renders' / 'frame_000.png'
ours = np.asarray(Image.open(cap).convert('L')).astype(np.float64) / 255 if cap.exists() else None
print(json.dumps({'ref_ramp': ramp_width(ref),
                  'capture': None if ours is None else {'mae': round(float(np.abs(ours - ref).mean()), 5), 'off_0.1': round(float((np.abs(ours - ref) > 0.1).mean()), 5), 'ramp': ramp_width(ours)},
                  'best': res[:8]}, indent=1))
