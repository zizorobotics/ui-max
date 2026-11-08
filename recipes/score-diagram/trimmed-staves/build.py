"""paper-ink-1: writes sketches/score-diagram/2226792-allotropie/piece.json (arena-2226792, Kayn's Allotropie) from the
traced geometry (trace.py -> traced.json) and measured boxes."""
import json
from pathlib import Path

ROOT = Path.cwd()
DIR = ROOT / 'sketches' / 'score-diagram' / '2226792-allotropie'
T = json.loads((DIR / 'traced.json').read_text(encoding='utf-8'))

doc = {
    'name': '2226792-allotropie',
    'width': 343, 'height': 500, 'fps': 30, 'loop': 0, 'seed': 5,
    'params': {
        'staffPen': {'value': 0.75, 'min': 0.2, 'max': 2, 'step': 0.05},
        'staffInk': {'value': 0.68, 'min': 0, 'max': 1, 'step': 0.01},
        'stemPen': {'value': 0.8, 'min': 0.2, 'max': 2, 'step': 0.05},
        'stemInk': {'value': 0.45, 'min': 0, 'max': 1, 'step': 0.01},
        'dot': {'value': 1.95, 'min': 0.5, 'max': 4, 'step': 0.05},
        'dotInk': {'value': 1.0, 'min': 0, 'max': 1, 'step': 0.01},
        'soft': {'value': 0.12, 'min': 0, 'max': 2, 'step': 0.01},
        'labelGrow': {'value': 0.15, 'min': -0.5, 'max': 1, 'step': 0.01},
    },
    'background': '#f8f9f9',
    'systems': {},
    'post': [['blur', {'radius': '$soft'}]],
    'display': {'flat': True},
}
S = doc['systems']
INK = '#141514'

# the staves: every numbered row is a staff ruled only where its notes fall, so its lines stop at the spires' edges; at
# 343 px the lines read as one grey, so they are ruled evenly (1.9 px) and each line's run is traced from the reference
ROW_Y = [19.84, 37.82, 55.84, 73.04, 89.93, 107.13, 140.07, 157.01, 174.51, 191.6, 208.5, 225.47,
         258.99, 276.06, 293.49, 310.47, 327.2, 344.5, 378.12, 395.51, 412.49, 430.04, 447.51]


def band(y):
    # a line inside a row's five-line staff (2.7 px apart round the row's digit) is full ink; between staves, lighter
    d = min(abs(y - r) for r in ROW_Y)
    return 1.0 if d <= 6.0 else 0.5


import random  # noqa: E402
RNG = random.Random(11)
# the press inks each ruled line a little differently (0.75-1 of the pen)
S['staves'] = {'type': 'strokes', 'gamma': 'srgb', 'color': INK, 'width': '$staffPen', 'opacity': '$staffInk', 'cap': 'butt',
               'paths': [{'points': [[a, y], [b, y]], 'opacity': round(band(y) * RNG.uniform(0.75, 1.0), 3)} for a, b, y in T['staff']]}

# the stems: long vertical strokes tying the notes of a burst across the rows
S['stems'] = {'type': 'strokes', 'gamma': 'srgb', 'color': INK, 'width': '$stemPen', 'opacity': '$stemInk', 'cap': 'butt',
              'paths': [[[x, a], [x, b]] for x, a, b, _ in T['stems']]}

# the ladders (t''): two rails and their rungs; the long one runs across the page with a break
LADDERS = [l for l in T['ladders'] if not (236 <= l['y'][0] <= 250)]
LADDERS += [{'x': [10.5, 97.0], 'y': [239.4, 245.0], 'rungs': [10.5 + 6.0 * k for k in range(15)]},
            {'x': [124.0, 336.0], 'y': [239.4, 245.0], 'rungs': [126.0 + 6.05 * k for k in range(35)]}]
rails, rungs = [], []
for l in LADDERS:
    (x0, x1), (ya, yb) = l['x'], l['y']
    rails += [[[x0, ya], [x1, ya]], [[x0, yb], [x1, yb]]]
    rungs += [[[x, ya], [x, yb]] for x in l['rungs'] if x0 - 0.5 <= x <= x1 + 0.5]
S['ladders'] = {'type': 'strokes', 'gamma': 'srgb', 'color': INK, 'width': 0.75, 'opacity': 0.55, 'cap': 'butt',
                'paths': rails + rungs}

# the notes: dots pressed on the stems, each as dark as the traced one (a light trace is a stem crossing a line)
def ink_of(v):
    return round(min(1.0, max(0.2, (0.6 - v) / 0.35)), 2)


S['notes'] = {'type': 'strokes', 'gamma': 'srgb', 'color': INK, 'width': '$dot', 'opacity': '$dotInk',
              'dots': [{'at': [x, y], 'size': '$dot', 'opacity': ink_of(v)} for x, y, v in T['dots']]}

# the row numbers and group letters, a grotesque (Arial stands in for the score's Helvetica), on measured ink boxes
LABELS = [
    ('1', [92.78, 16.61, 95.04, 23.07]), ('2', [89.96, 34.58, 94.09, 41.05]), ('3', [88.93, 52.63, 93.06, 59.05]),
    ('4', [86.77, 69.94, 91.09, 76.14]), ('5', [86.96, 86.82, 91.07, 93.04]), ('6', [60.76, 103.95, 65.31, 110.31]),
    ('v', [79.86, 60.9, 84.14, 66.16]), ('t″', [58.87, 120.67, 65.09, 126.12]),
    ('1', [57.95, 136.96, 60.11, 143.18]), ('2', [54.91, 153.91, 59.09, 160.11]), ('3', [52.66, 170.94, 57.07, 178.08]),
    ('x', [41.93, 180.66, 46.02, 185.21]), ('4', [49.92, 188.0, 54.4, 194.47]), ('5', [49.92, 204.92, 55.08, 212.09]),
    ('6', [50.93, 221.87, 55.05, 229.06]), ('t″', [2.62, 239.77, 8.56, 246.03]),
    ('1', [51.83, 255.92, 54.06, 262.06]), ('2', [51.6, 272.97, 55.28, 279.15]), ('3', [52.9, 289.9, 57.05, 297.07]),
    ('y', [44.66, 298.97, 49.05, 305.37]), ('4', [52.57, 307.0, 56.6, 313.3]), ('5', [54.96, 323.93, 59.07, 330.47]),
    ('6', [57.66, 340.93, 62.05, 348.06]), ('t″', [60.78, 358.9, 66.9, 365.06]),
    ('1', [61.96, 374.94, 64.07, 381.3]), ('2', [61.96, 391.96, 66.12, 399.06]), ('3', [63.9, 408.89, 68.05, 416.08]),
    ('z', [56.68, 418.7, 61.06, 423.42]), ('4', [63.9, 426.92, 68.07, 433.15]), ('5', [64.94, 443.95, 69.4, 451.07]),
]
for k, (text, box) in enumerate(LABELS):
    S[f'n{k:02d}'] = {'type': 'glyphs', 'text': text, 'font': '400 40px Arial', 'box': box, 'color': INK, 'gamma': 'srgb',
                      'grow': '$labelGrow'}

# the caption, printed small: the bold name, then the rest (its two italic titles set upright: a stand-in)
CAPTION = [
    ('Roland Kayn,', '700 40px Arial', [9.95, 481.6, 47.2, 488.0]),
    ('score for Allotropie, for multiple instrumental formations, 1962–64; reproduced on the insert', '400 40px Arial', [49.9, 480.8, 312.0, 488.0]),
    ('of the LP issue of Tektro. Image © courtesy of Ilse Kayn.', '400 40px Arial', [9.96, 488.0, 171.1, 497.1]),
]
for k, (text, font, box) in enumerate(CAPTION):
    S[f'cap{k}'] = {'type': 'glyphs', 'text': text, 'font': font, 'box': box, 'color': '#2a2b2a', 'gamma': 'srgb'}

doc['source'] = [
    'reference: each staff line\'s run (the spires\' silhouette), the stems, the note dots and the short ladders traced from the picture by trace.py (traced.json)',
    'reference: the row numbers, letters and caption transcribed (legible printed text) on ink boxes measured with boxes.py',
]
doc['derivedFrom'] = {'name': 'four-elements', 'edits': ['rebuilt: staves, stems, ladders and dots as strokes from traced geometry, glyph labels, blur for the print']}
doc['ref'] = 'arena-2226792'
(DIR / 'piece.json').write_text(json.dumps(doc, indent=1, ensure_ascii=False), encoding='utf-8')
print('wrote', DIR / 'piece.json', len(S), 'systems;', len(T['staff']), 'staff,', len(T['stems']), 'stems,', len(T['dots']), 'dots,', len(rails) // 2, 'ladders')
