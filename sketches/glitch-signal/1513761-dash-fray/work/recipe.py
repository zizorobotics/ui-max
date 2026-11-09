# Saves this piece as the template recipes/glitch-signal/dash-fray.json (+ dash-fray/dash.wgsl), with the recipe block and
# compare.py's numbers from renders/metrics.json. Run from the repo root after the last capture and compare:
#   python sketches/glitch-signal/1513761-dash-fray/work/recipe.py
import json
import os
import shutil

here = 'sketches/glitch-signal/1513761-dash-fray'
doc = json.load(open(f'{here}/piece.json'))
m = json.load(open(f'{here}/renders/metrics.json'))
metrics = {'overall': round(m['overall'], 3)}
for k, v in m.items():
    if isinstance(v, dict) and 'sim' in v and v['sim'] is not None:
        metrics[k] = round(v['sim'], 3)
doc['name'] = 'dash-fray'
doc['systems']['screen']['fs'] = 'file:dash-fray/dash.wgsl'
doc['recipe'] = {
    'family': 'glitch-signal',
    'vibe': ['signal & glitch', '1-bit & stipple'],
    'origin': 'bot-made',
    'by': 'signal-glitch-2',
    'reference': 'arena-1513761',
    'note': 'A text-mode screen whose cells never move, lit by bands that slide over it: one dash per cell on a measured diagonal lattice (dashAt: rows py apart, dashes px apart, every row drift on, the lattice sliding one pitch a loop); five band slots whose (top, bottom) are keys drivers measured off the gif and tracked so that slot s ends where slot s + 1 began (the loop closes by construction; every per-band noise reads the band age, slot + phase, so the seam is clean); ragged tops (teeth and lumps per column, edgesOf) with a bright lip; below each band the rows come loose (frayAt: loose row m hangs at m*py + c*(m*py)^2, waves by a noise that grows with depth, keeps runs of dashes by a noise, dims with depth). Grey out, then blur 0.25, bloom (the glow) and a gradient map of the cyan ramp. For any banded screen: re-measure the band table (work/build.py in the piece) and the lattice.',
    'verified': '2026-11-09',
    'rounds': 8,
    'eye': 68,
    'derivedFrom': None,
    'capture': {'frames': '0:90:3'},
    'metrics': metrics,
}
os.makedirs('recipes/glitch-signal/dash-fray', exist_ok=True)
shutil.copyfile(f'{here}/dash.wgsl', 'recipes/glitch-signal/dash-fray/dash.wgsl')
with open('recipes/glitch-signal/dash-fray.json', 'w') as fh:
    json.dump(doc, fh, indent=1)
print('wrote recipes/glitch-signal/dash-fray.json', metrics)
