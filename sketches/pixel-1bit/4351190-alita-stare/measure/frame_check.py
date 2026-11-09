"""The captured frame against the reference: pixels that differ at a 0.5 luma cut, the mean absolute luma error, and the
share of pixels off by more than 0.25. The reference's path comes from measure/grid.json.
usage: python frame_check.py <piece folder> (pixel-craft-2, 2026-11-09)"""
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
if ours.shape != ref.shape:
    sys.exit(f'sizes differ: ours {ours.shape}, reference {ref.shape}')
d = np.abs(ours - ref)
out = {'pixels_differ_at_half': int(((ours >= 0.5) != (ref >= 0.5)).sum()), 'mae': round(float(d.mean()), 5),
       'share_off_025': round(float((d > 0.25).mean()), 5), 'ink_share_ours': round(float((ours < 0.5).mean()), 4),
       'ink_share_ref': round(float((ref < 0.5).mean()), 4)}
print(json.dumps(out))
(piece / 'measure' / 'frame_check.json').write_text(json.dumps(out, indent=1) + '\n', encoding='utf-8')
