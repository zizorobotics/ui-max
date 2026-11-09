"""Save the piece as the template recipes/chroma-field/orb-run.json with its files in recipes/chroma-field/orb-run/.

python measure/recipe.py <rounds>   (reads renders/metrics.json for the scores)
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path('C:/Users/ASUS/Documents/Claude/UI-Design')
PIECE = ROOT / 'sketches/chroma-field/2122734-orb-run'
OUT = ROOT / 'recipes/chroma-field'
rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 0

doc = json.loads((PIECE / 'piece.json').read_text(encoding='utf-8'))
metrics = json.loads((PIECE / 'renders/metrics.json').read_text(encoding='utf-8'))
val = lambda v: round(v['sim'] if isinstance(v, dict) else v, 3)
keep = {k: val(metrics[k]) for k in ('overall', 'region', 'ink', 'cover', 'detail', 'scale', 'palette', 'edges', 'colour',
                                      'grain') if k in metrics}
doc['name'] = 'orb-run'
doc['systems']['print']['fs'] = 'file:orb-run/print.wgsl'
for k in ('label', 'source', 'ref'):
    doc.pop(k, None)
doc['recipe'] = {
    'family': 'chroma-field',
    'vibe': ['colour bloom', 'paper & ink'],
    'origin': 'bot-made',
    'by': 'colour-bloom-2',
    'reference': 'arena-2122734',
    'note': ('orb-bleed refitted and finished. A chemigram: dyes released from one orb run down the sheet, each as far as '
             'its wetness lets it; colour is the emulsion times exp(-sum of density x absorbance). Every number was fitted '
             'to the reference by a numpy twin of the shader (orb-run/twin.py: least squares in OKLab, noise at its mean): '
             'the black core narrows in a V under the orb, the indigo absorbs red and green alike, the run widens as it '
             'falls. A fourth dye is the blue\'s fast cyan front (red only, stronger on one side). The emulsion was brushed '
             'on in vertical strokes: each stroke ends at a measured height (st0-st4, orb-run/edge.py), the pink stops at '
             'its own stroke ends above them (pk0-pk6: x0, x1, end, the share left below), pools just above each end and '
             'shows bristle streaks only in the last ~30 px; a row of bristle teeth on the edge. For another brushed print: '
             'measure the strokes with edge.py and brush.py, refit with twin.py.'),
    'verified': '2026-11-09',
    'metrics': keep,
    'rounds': rounds,
    'derivedFrom': 'orb-bleed',
}
(OUT / 'orb-run').mkdir(parents=True, exist_ok=True)
for f in ('print.wgsl', 'measure/twin.py', 'measure/edge.py', 'measure/brush.py'):
    shutil.copyfile(PIECE / f, OUT / 'orb-run' / Path(f).name)
(OUT / 'orb-run.json').write_text(json.dumps(doc, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
print('wrote', OUT / 'orb-run.json', keep)
