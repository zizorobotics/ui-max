"""Save this piece as the template recipes/chroma-field/stick-heap.json, with the fitter and builder in
recipes/chroma-field/stick-heap/. python measure/recipe.py <rounds>"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path('C:/Users/ASUS/Documents/Claude/UI-Design')
PIECE = ROOT / 'sketches/chroma-field/47743789-stick-heap'
OUT = ROOT / 'recipes/chroma-field'
rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 0
doc = json.loads((PIECE / 'piece.json').read_text(encoding='utf-8'))
metrics = json.loads((PIECE / 'renders/metrics.json').read_text(encoding='utf-8'))
val = lambda v: round(v['sim'] if isinstance(v, dict) else v, 3)
keep = {k: val(metrics[k]) for k in ('overall', 'region', 'ink', 'cover', 'detail', 'scale', 'palette', 'edges', 'colour',
                                      'layout', 'orientation') if k in metrics}
doc['name'] = 'stick-heap'
for k in ('label', 'source', 'ref'):
    doc.pop(k, None)
doc['recipe'] = {
    'family': 'chroma-field',
    'vibe': ['colour bloom', 'flat editorial'],
    'origin': 'bot-made',
    'by': 'colour-bloom-2',
    'reference': 'arena-47743789',
    'note': ('A heap of straight tapered sticks (a p5 sketch: circles swept along a segment, radius and colour lerped end '
             'to end), each one uneven capsule with a linear gradient along itself in sRGB (lerpColor), laid on with the '
             'shape system\'s gamma srgb as a 2D canvas does, in drawing order; letterbox bars and a white title. The sticks '
             'are not placed by eye: stick-heap/capsules.py fits them to any picture of straight tapered strokes (greedy '
             'analysis by synthesis on a half-size twin, each stick\'s end colours solved in closed form, the order repaired '
             'pair by pair from which gradient shows in each overlap, every stick refitted against the stack above and '
             'below it), and stick-heap/build.py writes the document. For another heap: run capsules.py on it (--mask a '
             'white title\'s box), then build.py; read the title box off the picture.'),
    'verified': '2026-11-09',
    'metrics': keep,
    'rounds': rounds,
    'derivedFrom': None,
}
(OUT / 'stick-heap').mkdir(parents=True, exist_ok=True)
for f in ('measure/capsules.py', 'measure/build.py', 'measure/title.py'):
    shutil.copyfile(PIECE / f, OUT / 'stick-heap' / Path(f).name)
(OUT / 'stick-heap.json').write_text(json.dumps(doc, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
print('wrote', OUT / 'stick-heap.json', keep)
