"""Write measure/structure.json as a fold: the white cells left of (and on) the axis as runs with mirror <axis>, so the
breaks transcribe.py adds are what the hand changed on the right. usage: python fold.py <measure dir> <axis>
(pixel-craft-2, 2026-11-09)"""
import json
import sys
from pathlib import Path

import numpy as np

from transcribe import runs_dict

D = Path(sys.argv[1])
axis = float(sys.argv[2])
art = np.load(D / 'art.npy').astype(bool)
left = art.copy()
left[:, int(np.floor(axis)) + 1:] = False
structure = [{'runs': runs_dict(left), 'mirror': axis, 'note': f'the face folded about column {axis}: its left half and the mirror image'}]
(D / 'structure.json').write_text(json.dumps(structure, indent=1) + '\n', encoding='utf-8')
print(json.dumps({'left_runs': sum(len(v) for v in runs_dict(left).values())}))
