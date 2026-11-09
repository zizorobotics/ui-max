"""Write piece.json for arena-4000934 from fit.json (the masses as feathered ellipses with keys per frame).
python sketches/chroma-field/4000934-rhum-scan/measure/build.py
"""
from pathlib import Path
import json

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
fit = json.load(open(HERE / 'fit.json'))
T = len(fit['frames'])

shapes = [{'shape': 'box', 'rect': [-20, -20, 520, 310], 'fill': fit['ground']}]
for k, L in enumerate(fit['layers']):
    at_keys = [[round(t / T, 5), fr[k]['at']] for t, fr in enumerate(fit['frames'])]
    r_keys = [[round(t / T, 5), fr[k]['r']] for t, fr in enumerate(fit['frames'])]
    fe_keys = [[round(t / T, 5), fr[k]['feather']] for t, fr in enumerate(fit['frames'])]
    shapes.append({
        'shape': 'ellipse',
        'at': {'driver': 'keys', 'keys': at_keys},
        'r': {'driver': 'keys', 'keys': r_keys},
        'rotate': L['rotate'], 'feather': {'driver': 'keys', 'keys': fe_keys}, 'fill': L['fill'],
    })

doc = {
    'name': '4000934-rhum-scan',
    'ref': 'arena-4000934',
    'label': 'effect/scan-grain: a print-and-scan grain in display values, strongest where an ink is half laid, a new scan per frame, over seven feathered masses fitted to the clip and keyed per frame',
    'note': ('vibe: colour bloom. Process: a blurred music video printed frame by frame and scanned back. The video is seven '
             'soft colour masses (feathered ellipses over a red ground, places and sizes fitted to the gif and keyed per '
             'frame, so they drift and swell as the clip does), defocused once more by a blur (the video\'s own softness, '
             'which also takes the crease off the thin pale band); the print and scan is effect/scan-grain: a fresh grain '
             'every frame in display values, mostly grey, strongest where an ink is half laid (coverage 1: the solid red '
             'and navy quiet, the green and violet grainy, as measured), softened by the scanner. '
             'Refuses: edges, figures, type, bloom, film grain tinted by the colour, a still grain.'),
    'source': ['measured: the seven masses (place, radii, tilt, feather, colour) fitted to the gif\'s time-mean and their '
               'drift per frame (measure/fit.py)'],
    'width': 480, 'height': 270, 'fps': 12.5, 'loop': T, 'seed': 7,
    'background': fit['ground'],
    'plugins': ['effect/scan-grain'],
    'systems': {'field': {'type': 'shape', 'shapes': shapes}},
    'post': [['blur', {'radius': 6}],
             ['scanGrain', {'amount': 0.034, 'mono': 0.84, 'soft': 0.15, 'block': 0.3, 'coverage': 1, 'dark': 0.3, 'seed': 1}]],
    'display': {'flat': True},
}
json.dump(doc, open(PIECE / 'piece.json', 'w'), indent=1)
print('wrote', PIECE / 'piece.json', len(shapes), 'shapes,', T, 'keys each')
