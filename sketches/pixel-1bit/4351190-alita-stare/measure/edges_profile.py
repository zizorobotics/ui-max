"""Where does the capture differ from the reference? Mean signed and absolute luma error for the first and last 12 rows
and columns, and the reference's and our mean luma there. usage: python edges_profile.py <piece folder>
(pixel-craft-2, 2026-11-09)"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

piece = Path(sys.argv[1]).resolve()
ROOT = next(p for p in [piece, *piece.parents] if (p / 'collection' / 'manifest.json').exists())
g = json.loads((piece / 'measure' / 'grid.json').read_text(encoding='utf-8'))
ref = np.asarray(Image.open(ROOT / g['ref']).convert('L')).astype(np.float64) / 255
ours = np.asarray(Image.open(piece / 'renders' / 'frame_000.png').convert('L')).astype(np.float64) / 255
d = ours - ref
H, W = ref.shape
n = 12
prof = {
    'top_rows': [[i, round(float(d[i].mean()), 4), round(float(np.abs(d[i]).mean()), 4), round(float(ref[i].mean()), 3), round(float(ours[i].mean()), 3)] for i in range(n)],
    'bottom_rows': [[H - 1 - i, round(float(d[H - 1 - i].mean()), 4), round(float(np.abs(d[H - 1 - i]).mean()), 4), round(float(ref[H - 1 - i].mean()), 3), round(float(ours[H - 1 - i].mean()), 3)] for i in range(n)],
    'left_cols': [[i, round(float(d[:, i].mean()), 4), round(float(np.abs(d[:, i]).mean()), 4), round(float(ref[:, i].mean()), 3), round(float(ours[:, i].mean()), 3)] for i in range(n)],
    'right_cols': [[W - 1 - i, round(float(d[:, W - 1 - i].mean()), 4), round(float(np.abs(d[:, W - 1 - i]).mean()), 4), round(float(ref[:, W - 1 - i].mean()), 3), round(float(ours[:, W - 1 - i].mean()), 3)] for i in range(n)],
    'interior_mae': round(float(np.abs(d[n:-n, n:-n]).mean()), 5),
}
print(json.dumps(prof))
