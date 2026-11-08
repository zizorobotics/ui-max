"""paper-ink-1: writes sketches/score-diagram/1205181-nested-scales/piece.json (arena-1205181) from measured numbers.
Every number below was read off the reference with tools/boxes.py (line h/v, boxes) and pixel dumps."""
import json
import sys
from pathlib import Path

ROOT = Path.cwd()
OUT = ROOT / 'sketches' / 'score-diagram' / '1205181-nested-scales' / 'piece.json'
WORDS = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
# the scan split '1998)' after its wide '1': join the last two marks of line 6
if WORDS[-1]['text'] == '?':
    a, b = WORDS[-2], WORDS[-1]
    a['box'] = [min(a['box'][0], b['box'][0]), min(a['box'][1], b['box'][1]), max(a['box'][2], b['box'][2]), max(a['box'][3], b['box'][3])]
    WORDS.pop()

P = {
    'pen': 2.95,        # the rings' pen (px)
    'frame': 3.6,       # the frame's thick rule
    'hair': 0.7,        # the frame's thin inner rule
    'arrow': 0.75,      # the arrows' shafts
    'soft': 0.06,       # the figure bitmap's resampling softness: a in a 3-tap [a, 1 - 2a, a] display-value filter
}
SOFT = len(sys.argv) < 3 or sys.argv[2] != 'crisp'

doc = {
    'name': '1205181-nested-scales',
    'width': 369, 'height': 349, 'fps': 30, 'loop': 0, 'seed': 11,
    'params': {
        'pen': {'value': P['pen'], 'min': 1, 'max': 6, 'step': 0.05},
        'frame': {'value': P['frame'], 'min': 1, 'max': 6, 'step': 0.05},
        'hair': {'value': P['hair'], 'min': 0.2, 'max': 2, 'step': 0.05},
        'arrow': {'value': P['arrow'], 'min': 0.3, 'max': 2, 'step': 0.05},
        'soft': {'value': P['soft'], 'min': 0, 'max': 0.33, 'step': 0.01},
        'labelGrow': {'value': 0.2, 'min': -0.5, 'max': 1, 'step': 0.01},
        'labelInk': {'value': 0.68, 'min': 0, 'max': 1, 'step': 0.01},
    },
    'background': [1, 1, 1],
    'systems': {},
    'post': [],
    'display': {'flat': True},
}
S = doc['systems']

# the word processor's double border: a thick rule and a hairline inside it (centre lines measured on each side)
FIG = {'into': 'fig'} if SOFT else {}
S['frame'] = {'type': 'shape', 'gamma': 'srgb', **FIG, 'shapes': [
    {'shape': 'box', 'rect': [48.1, 16.33, 302.34 - 48.1, 216.28 - 16.33], 'stroke': '#000000', 'strokeWidth': '$frame'},
    {'shape': 'box', 'rect': [51.5, 19.45, 299.45 - 51.5, 213.3 - 19.45], 'stroke': '#000000', 'strokeWidth': '$hair'},
]}

# four rings, each measured on its own: centres drift left inward, every ring 3.5 % taller than wide (the figure was
# scaled unevenly before the screenshot). The outer ring is drawn from its left point round to it again: a hair of a
# seam stays at 9 o'clock where the pen started and stopped (butt ends).
RINGS = [
    ([171.0, 108.53], [50.3, 52.12], 180.25, 539.75),
    ([170.7, 108.65], [37.8, 39.14], 0, 360),
    ([170.4, 108.66], [23.08, 23.86], 0, 360),
    ([169.5, 108.71], [10.68, 10.94], 0, 360),
]
S['rings'] = {'type': 'strokes', 'gamma': 'srgb', 'color': '#000000', 'width': '$pen', 'cap': 'butt', **FIG, 'generate': [
    {'shape': 'circle', 'center': c, 'radius': r, 'start': a0, 'end': a1} for c, r, a0, a1 in RINGS]}

# three pairs of opposed arrows, each pair across one gap between rings (inward, then outward), tip at the end
ARROWS = [
    [[140.6, 69.6], [146.3, 76.5]], [[150.2, 72.6], [145.2, 66.0]],      # outer gap, upper left
    [[193.3, 78.8], [186.6, 85.6]], [[189.3, 89.7], [195.8, 83.7]],      # middle gap, upper right
    [[149.2, 112.4], [156.3, 110.2]], [[157.6, 114.9], [150.3, 117.4]],  # inner gap, left
]
S['arrows'] = {'type': 'strokes', 'gamma': 'srgb', 'color': '#000000', 'width': '$arrow', 'cap': 'butt', **FIG,
               'arrow': 'end', 'arrowSize': 2.8, 'arrowAngle': 26, 'arrowFill': True,
               'paths': [{'points': p} for p in ARROWS]}

# the ring labels: tiny Times New Roman, each on its measured ink box
for name, text, box in [('lS', 'S', [166.35, 105.2, 170.75, 111.8]), ('lS1', 'S+1', [171.0, 121.3, 182.1, 127.3]),
                        ('lS2', 'S+2', [179.2, 133.0, 191.6, 138.9]), ('lS3', 'S+3', [186.0, 146.0, 197.7, 151.8])]:
    S[name] = {'type': 'glyphs', 'text': text, 'font': '400 40px "Times New Roman"', 'box': box,
               'color': '#000000', 'gamma': 'srgb', 'grow': '$labelGrow', 'opacity': '$labelInk', **FIG}

# the figure is a bitmap placed in the PDF: the viewer resamples it, so its edges are softer than the live caption's
if SOFT:
    S['soften'] = {'type': 'shader', 'fs': 'file:soften.wgsl', 'inputs': {'fig': '@fig'}, 'params': {'soften': '$soft'},
                   'blend': 'opaque'}

# the caption: Arial set justified by the word processor; every word on its own measured ink box (the justified gaps
# are where the boxes put them)
for k, w in enumerate(WORDS):
    S[f'w{k:02d}'] = {'type': 'glyphs', 'text': w['text'], 'font': '400 40px Arial', 'box': w['box'],
                      'color': '#000000', 'gamma': 'srgb'}

doc['source'] = ['reference: the caption words and the S, S+1..S+3 labels transcribed (legible printed text); every mark placed on ink boxes measured with boxes.py (no traced masks, no pixels copied)']
doc['derivedFrom'] = {'name': 'four-elements', 'edits': ['rebuilt as a screen render: black on white, gamma srgb, display flat, no paper']}
doc['ref'] = 'arena-1205181'
OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False), encoding='utf-8')
print('wrote', OUT, len(S), 'systems')
