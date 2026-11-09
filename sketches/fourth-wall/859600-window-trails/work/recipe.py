# Saves this piece as the template recipes/fourth-wall/window-trails.json (+ window-trails/trails.wgsl), with the recipe
# block and compare.py's numbers. Run from the repo root after the last capture and compare:
#   python sketches/fourth-wall/859600-window-trails/work/recipe.py
import json
import os
import shutil

here = 'sketches/fourth-wall/859600-window-trails'
doc = json.load(open(f'{here}/piece.json'))
m = json.load(open(f'{here}/renders/metrics.json'))
metrics = {'overall': round(m['overall'], 3)}
for k, v in m.items():
    if isinstance(v, dict) and v.get('sim') is not None:
        metrics[k] = round(v['sim'], 3)
os.makedirs('recipes/fourth-wall/window-trails', exist_ok=True)
shutil.copyfile(f'{here}/trails.wgsl', 'recipes/fourth-wall/window-trails/trails.wgsl')
doc['name'] = 'window-trails'
doc['systems']['screen']['fs'] = 'file:window-trails/trails.wgsl'
doc['recipe'] = {
    'family': 'fourth-wall',
    'vibe': ['signal & glitch', 'op & warp'],
    'origin': 'bot-made',
    'by': 'signal-glitch-2',
    'reference': 'arena-859600',
    'note': 'A never-repainted desktop without a persistent layer: a lap of copies of a drawn window at fixed places round a closed path (pathAt: a superellipse in polar form, so the copies stay even), each pixel showing the most recent copy that covers it (the live window at U.phi, then back one lap: a bounded loop with an early exit), so the drag direction alone decides which edge of the older copies shows and a box stacks into a twisted ribbon; paced() spaces the copies by the drag pace round the lap. Under it a stand-in editor (code dashes, a second window, the desk band). Swap windowShade for any sprite and pathAt for any closed path; a path by hand with stops needs a never-cleared layer instead.',
    'verified': '2026-11-09',
    'rounds': 4,
    'eye': 55,
    'derivedFrom': None,
    'capture': {'frames': '0:68:2'},
    'metrics': metrics,
}
with open('recipes/fourth-wall/window-trails.json', 'w') as fh:
    json.dump(doc, fh, indent=1)
print('wrote recipes/fourth-wall/window-trails.json', metrics)
