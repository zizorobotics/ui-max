# Saves this piece as the template recipes/glitch-signal/crt-swirl.json (+ crt-swirl/: the shader and the four field
# keys), with the recipe block and compare.py's numbers. Run from the repo root after the last capture and compare:
#   python sketches/glitch-signal/3900170-crt-swirl/work/recipe.py
import json
import os
import shutil

here = 'sketches/glitch-signal/3900170-crt-swirl'
out = 'recipes/glitch-signal/crt-swirl'
doc = json.load(open(f'{here}/piece.json'))
m = json.load(open(f'{here}/renders/metrics.json'))
metrics = {'overall': round(m['overall'], 3)}
for k, v in m.items():
    if isinstance(v, dict) and v.get('sim') is not None:
        metrics[k] = round(v['sim'], 3)
os.makedirs(out, exist_ok=True)
shutil.copyfile(f'{here}/swirl.wgsl', f'{out}/swirl.wgsl')
for name, spec in doc['images'].items():
    shutil.copyfile(f'{here}/{spec["url"]}', f'{out}/{spec["url"]}')
    spec['url'] = f'crt-swirl/{spec["url"]}'
doc['name'] = 'crt-swirl'
doc['systems']['tube']['fs'] = 'file:crt-swirl/swirl.wgsl'
doc['recipe'] = {
    'family': 'glitch-signal',
    'vibe': ['signal & glitch', 'colour bloom'],
    'origin': 'bot-made',
    'by': 'signal-glitch-2',
    'reference': 'arena-3900170',
    'note': 'A hue field that cycles in place, as data: coarse keys of the field (PNG loaded with srgb false: hue as a vector scaled by saturation in r, g; value in b) each turned to now by the cycle since its frame (U.cyc keys, U.cycK) and blended by hat weights (U.wK, a vec4 keys driver), so hues never cross-fade through grey; a ridge raster in a frame twisted about the centre (turn + swirl * exp(-r / swirlR)), warped by a looping noise, broken into pieces along the lines and washing to white on the crests; a tube with its own corner radii. For another cycling colour field: measure the residual hue_f - hue_0 + f/N first (one field cycling, or a moving one?), then write the keys (the piece\'s work/field.py, stable.py).',
    'verified': '2026-11-09',
    'rounds': 6,
    'eye': 70,
    'derivedFrom': None,
    'capture': {'frames': '0:39'},
    'metrics': metrics,
}
with open('recipes/glitch-signal/crt-swirl.json', 'w') as fh:
    json.dump(doc, fh, indent=1)
print('wrote recipes/glitch-signal/crt-swirl.json', metrics)
