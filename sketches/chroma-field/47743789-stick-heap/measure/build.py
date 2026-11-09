"""piece.json from the fitted sticks: python measure/build.py <caps.json> <piece dir> <name> <title text> <title box x0 y0 x1 y1>
[--font "..."] [--width 480 --height 360]

The sticks become one shape system (gamma srgb, as a 2D canvas lays its edges) of uneven capsules, each filled with a
linear gradient along itself in sRGB (p5's lerpColor); the letterbox bars a second shape system on top; the title glyphs.
"""
import argparse
import json
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument('caps')
ap.add_argument('piece')
ap.add_argument('name')
ap.add_argument('title')
ap.add_argument('tbox', type=float, nargs=4)
ap.add_argument('--font', default='500 20px "Segoe UI"')
ap.add_argument('--width', type=int, default=480)
ap.add_argument('--height', type=int, default=360)
ap.add_argument('--ref', default=None)
ap.add_argument('--grow', type=float, default=0.0)
ap.add_argument('--blur', type=float, default=0.0)  # a video thumbnail's softness (scaled and compressed)
ap.add_argument('--shadow', nargs=2, default=None)  # the title's soft shadow: grey and blur radius ("#a0a0a0" 2)
ap.add_argument('--drop-grey', type=float, nargs=4, default=None)  # drop pale grey sticks centred in this box (a
# fitter's guess at a title's shadow)
ap.add_argument('--pale', type=float, default=None)  # with --drop-grey: also drop sticks whose both ends are this pale
a = ap.parse_args()

caps = json.load(open(a.caps))
x0, y0, x1, y1 = caps['box']
shapes = []
unhex = lambda s: [int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)]
dropped = 0
for c in caps['capsules']:
    if a.drop_grey:
        mx, my = (c['from'][0] + c['to'][0]) / 2, (c['from'][1] + c['to'][1]) / 2
        cols = [unhex(c['c1']), unhex(c['c2'])]
        grey = all(max(v) - min(v) < 0.14 and min(v) > 0.55 for v in cols) or \
            (a.pale is not None and all(min(v) > a.pale for v in cols))
        bx0, by0, bx1, by1 = a.drop_grey
        if grey and bx0 <= mx <= bx1 and by0 <= my <= by1:
            dropped += 1
            continue
    shapes.append({'shape': 'capsule', 'from': c['from'], 'to': c['to'], 'r': c['r'],
                   'fill': {'linear': c['from'] + c['to'], 'stops': [c['c1'], c['c2']], 'space': 'srgb'}})
doc_path = Path(a.piece) / 'piece.json'
old = json.loads(doc_path.read_text(encoding='utf-8')) if doc_path.exists() else {}
doc = {
    'name': a.name,
    'width': a.width, 'height': a.height, 'fps': 1, 'loop': 1, 'seed': 1,
    'background': caps['ground'],
    'systems': {
        'sticks': {'type': 'shape', 'gamma': 'srgb', 'shapes': shapes},
        **({
            'shadeSheet': {'type': 'shape', 'into': 'shade', 'shapes': [
                {'shape': 'box', 'rect': [-4, -4, a.width + 4, a.height + 4], 'fill': '#ffffff'}]},
            'shadeText': {'type': 'glyphs', 'into': 'shade', 'text': a.title, 'font': a.font, 'box': a.tbox,
                          'color': a.shadow[0], **({'grow': a.grow} if a.grow else {})},
            'shadow': {'type': 'finish', 'src': '@shade', 'blend': 'multiply',
                       'post': [['blur', {'radius': float(a.shadow[1])}]]},
        } if a.shadow else {}),
        'title': {'type': 'glyphs', 'text': a.title, 'font': a.font, 'box': a.tbox, 'color': '#ffffff',
                  **({'grow': a.grow} if a.grow else {})},
        'bars': {'type': 'shape', 'gamma': 'srgb', 'shapes': [
            {'shape': 'box', 'rect': [-2, -2, a.width + 2, y0], 'fill': '#000000'},
            {'shape': 'box', 'rect': [-2, y1, a.width + 2, a.height + 2], 'fill': '#000000'}]},
    },
    'post': [['blur', {'radius': a.blur}]] if a.blur else [],
    'display': {'flat': True},
}
for k in ('ref', 'label', 'source', 'note'):
    if k in old:
        doc[k] = old[k]
if a.ref:
    doc['ref'] = a.ref
doc_path.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
print('wrote', doc_path, len(shapes), 'sticks', '(%d pale grey dropped under the title)' % dropped if dropped else '')
