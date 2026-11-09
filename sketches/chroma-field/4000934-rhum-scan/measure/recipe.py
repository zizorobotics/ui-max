"""Write the template recipes/chroma-field/scan-clip.json from this piece and its compare numbers.
python sketches/chroma-field/4000934-rhum-scan/measure/recipe.py
"""
from pathlib import Path
import json

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
ROOT = HERE.parents[3]
doc = json.load(open(PIECE / 'piece.json'))
m = json.load(open(PIECE / 'renders' / 'metrics.json'))
metrics = {'overall': round(m['overall'], 3)}
for k in ('ink', 'cover', 'detail', 'scale', 'motion', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'grain', 'pixel', 'region'):
    if isinstance(m.get(k), dict) and 'sim' in m[k]:
        metrics[k] = round(m[k]['sim'], 3)
doc['name'] = 'scan-clip'
doc['recipe'] = {
    'family': 'chroma-field', 'vibe': ['colour bloom'], 'origin': 'bot-made', 'by': 'colour-bloom-1',
    'reference': 'arena-4000934',
    'note': ('A blurred music clip printed and scanned back frame by frame (arena-4000934). The clip is seven feathered '
             'ellipses over a red ground, fitted to the gif\'s time-mean and keyed per frame by scan-clip/fit.py (place, '
             'radii and feather drift with the clip; colours and tilt held), then a blur for the video\'s own softness '
             '(it also takes the crease off a feathered shape thinner than its feather). The print and scan is '
             'effect/scan-grain with coverage 1: a fresh grain every frame in display values, mostly grey, strongest '
             'where an ink is half laid (the solid red and navy quiet, the green and violet grainy, as measured per '
             'region). To reuse on another blurred field: extract the gif\'s frames, write a layers.json first guess '
             '(scan-clip/layers.json is this one), run fit.py --frames <dir> --layers <json> --write <piece.json>, then '
             'set scanGrain\'s amount against the reference\'s grain per region. Misses: the pink slab\'s crisp top edge '
             'and the green notch at the right in the middle frames stay soft (an ellipse is too round for a slab with '
             'a corner; a polygon would say it); the comparer reads a 2 px grid the gif barely has (pixel 0.25).'),
    'verified': '2026-11-09', 'metrics': metrics, 'rounds': 7, 'derivedFrom': None,
}
out = ROOT / 'recipes' / 'chroma-field' / 'scan-clip.json'
json.dump(doc, open(out, 'w'), indent=1)
print('wrote', out, metrics)
