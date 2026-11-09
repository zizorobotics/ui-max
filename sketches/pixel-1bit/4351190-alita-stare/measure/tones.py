"""The reference's two tones in colour: the mean RGB of its black and white cores (pixels at least 2 px from any cut),
and its chroma, against our capture. usage: python tones.py <piece folder> (pixel-craft-2, 2026-11-09)"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

piece = Path(sys.argv[1]).resolve()
ROOT = next(p for p in [piece, *piece.parents] if (p / 'collection' / 'manifest.json').exists())
g = json.loads((piece / 'measure' / 'grid.json').read_text(encoding='utf-8'))
ref = np.asarray(Image.open(ROOT / g['ref']).convert('RGB')).astype(np.float64)
L = ref.mean(axis=2) / 255
white = L >= 0.5
core_w = ndi.binary_erosion(white, iterations=2)
core_b = ndi.binary_erosion(~white, iterations=2)
out = {}
for name, m in (('white', core_w), ('black', core_b)):
    px = ref[m]
    out[name] = {'mean_rgb': [round(v, 2) for v in px.mean(axis=0)], 'std_rgb': [round(v, 2) for v in px.std(axis=0)],
                 'chroma_mean': round(float((px.max(axis=1) - px.min(axis=1)).mean()), 2)}
edge = ~(core_w | core_b)
pe = ref[edge]
out['edges'] = {'share': round(float(edge.mean()), 4), 'chroma_mean': round(float((pe.max(axis=1) - pe.min(axis=1)).mean()), 2),
                'distinct_colours': int(len(np.unique(ref.reshape(-1, 3).astype(np.uint8), axis=0)))}
ours_p = piece / 'renders' / 'frame_000.png'
if ours_p.exists():
    ours = np.asarray(Image.open(ours_p).convert('RGB')).astype(np.float64)
    out['ours_distinct_colours'] = int(len(np.unique(ours.reshape(-1, 3).astype(np.uint8), axis=0)))
print(json.dumps(out, indent=1))
