"""Write the piece (piece.json and its path files) from measure/net.json and the traced paths.
Run: python sketches/score-diagram/2601514-phobos-net/measure/build.py
"""
import os
import re
import json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
PIECE = os.path.dirname(HERE)
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'creative-technologies-4m3a2ffks9c',
                   '2601514-phobos-maxridge-poster-1-jpg', 'original.jpg')
net = json.load(open(os.path.join(HERE, 'net.json')))
W, H = net['size']
P = json.load(open(os.path.join(HERE, 'params.json')))


def svg(points_list):
    out = []
    for pts in points_list:
        out.append('M ' + ' L '.join(f'{x:.2f} {y:.2f}' for x, y in pts))
    return '\n'.join(out) + '\n'


# edges by colour
for colour in ('red', 'orange'):
    runs = [e['points'] for e in net['edges'] if e['colour'] == colour]
    open(os.path.join(PIECE, f'edge_{colour}.path'), 'w').write(svg(runs))

# the traced graticule without its specks (subpaths shorter than minLen px)
def clean(src, dst, min_len):
    text = open(os.path.join(PIECE, src)).read()
    keep = []
    for sub in re.split(r'(?=M)', text):
        nums = [float(v) for v in re.findall(r'-?\d+(?:\.\d+)?', sub)]
        if len(nums) < 4:
            continue
        pts = np.array(nums[: len(nums) // 2 * 2]).reshape(-1, 2)
        L = float(np.hypot(*np.diff(pts, axis=0).T).sum())
        if L >= min_len:
            keep.append(sub.strip())
    open(os.path.join(PIECE, dst), 'w').write('\n'.join(keep) + '\n')
    return len(keep)


ng = clean('graticule.path', 'graticule_clean.path', P['minLen'])
nr = clean('route.path', 'route_clean.path', 20)
print('graticule subpaths kept', ng, 'route', nr)

# N. and S.: the dark letters' boxes inside the net
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
dark = img.max(axis=2) < 70


def letter_box(x0, y0, x1, y1):
    m = dark[y0:y1, x0:x1]
    lb, k = ndi.label(ndi.binary_dilation(m, iterations=2))
    best = None
    for i, sl in enumerate(ndi.find_objects(lb)):
        a = int((lb[sl] == i + 1).sum())
        if a > 300 and (best is None or a > best[0]):
            best = (a, sl)
    sl = best[1]
    return [x0 + sl[1].start + 2, y0 + sl[0].start + 2, x0 + sl[1].stop - 2, y0 + sl[0].stop - 2]


# the letters sit on graticule lines, so their boxes are read off the picture by eye
nbox = [1212, 839, 1289, 899]
sbox = [954, 2363, 997, 2446]
# the red corner dots, by eye, snapped to the nearest detected red blob
CORNERS = [(259, 225), (393, 217), (184, 363), (1702, 79), (204, 2701), (377, 2849), (409, 3006), (2117, 3031), (2238, 3009)]
reds = np.array(net['dots']['red'])
red_dots = []
for cx, cy in CORNERS:
    d = np.hypot(reds[:, 0] - cx, reds[:, 1] - cy)
    j = int(np.argmin(d))
    red_dots.append((float(reds[j, 0]), float(reds[j, 1])) if d[j] < 25 else (cx, cy))
print('red corner dots', red_dots)

texts = ['a.', 'b.', 'a.', 'c.', 'd.', 'd.', 'd.', '7.', '8.', 'e.', '6.', '9.', 'e.', 'e.', '5.', '4.', '3.', 'c.', 'c.', None,
         'b.', 'a.', 'b.']
systems = {}
systems['height'] = {'type': 'shader', 'into': 'height', 'fs': 'file:craters.wgsl', 'params': P['craters']}
systems['moon'] = {'type': 'finish', 'src': '@height', 'into': 'moon', 'post': [['relief', dict(P['relief'], height='@height')]]}
systems['netm'] = {'type': 'shape', 'into': 'netm', 'shapes': [{'shape': 'polygon', 'points': net['outline'], 'fill': '#ffffff'}]}
systems['sheet'] = {'type': 'shader', 'inputs': {'moon': '@moon', 'netm': '@netm'}, 'fs': 'file:sheet.wgsl',
                    'params': {'paper': P['paper']}}
systems['graticule'] = {'type': 'strokes', 'svg': ['file:graticule_clean.path'], 'width': P['lineWidth'], 'color': '#131313',
                        'cap': 'round', 'join': 'round'}
systems['route'] = {'type': 'strokes', 'svg': ['file:route_clean.path'], 'width': P['routeWidth'], 'color': '#e525e4',
                    'cap': 'round', 'join': 'round'}
systems['edgeOrange'] = {'type': 'strokes', 'svg': ['file:edge_orange.path'], 'width': P['edgeWidth'], 'color': '#f1ab5c',
                         'cap': 'round', 'join': 'round'}
systems['edgeRed'] = {'type': 'strokes', 'svg': ['file:edge_red.path'], 'width': P['edgeWidth'], 'color': '#ed1e24',
                      'cap': 'round', 'join': 'round'}
dots = []
for x, y, rr in net['dots']['orange']:
    if rr >= 8:
        dots.append({'shape': 'circle', 'at': [x, y], 'r': 10.5, 'fill': '#f1ab5c'})
for x, y in red_dots:
    dots.append({'shape': 'circle', 'at': [x, y], 'r': 11.5, 'fill': '#ed1e24'})
for x, y, rr in net['dots']['white']:
    if rr >= 7:
        dots.append({'shape': 'circle', 'at': [x, y], 'r': 10.0, 'fill': '#ffffff', 'stroke': '#f1ab5c', 'strokeWidth': 3.2})
for x, y, rr in net['dots']['green']:
    if rr >= 24:   # the pins' rings; the green 'm.' letters measure 23
        dots.append({'shape': 'circle', 'at': [x, y], 'r': 22.0, 'fill': '#ed1e24', 'stroke': '#7cc576', 'strokeWidth': 6.5})
systems['dots'] = {'type': 'shape', 'shapes': dots}
k = 0
for t, box in zip(texts, net['labels']):
    if t is None:
        continue
    systems[f'label{k:02d}'] = {'type': 'glyphs', 'text': t, 'font': '400 64px Arial', 'box': box[:4], 'color': '#131313',
                                'gamma': 'srgb'}
    k += 1
gtexts = ['m.', 'n.', 'n.', 'm.']
for j, (t, box) in enumerate(zip(gtexts, net['green_labels'])):
    systems[f'pin{j}'] = {'type': 'glyphs', 'text': t, 'font': '700 64px Georgia', 'box': box[:4], 'color': '#7cc576',
                          'gamma': 'srgb'}
systems['north'] = {'type': 'glyphs', 'text': 'N.', 'font': '700 80px Georgia', 'box': nbox, 'color': '#131313', 'gamma': 'srgb'}
systems['south'] = {'type': 'glyphs', 'text': 'S', 'font': '700 80px Georgia', 'box': sbox, 'color': '#131313', 'gamma': 'srgb'}
sb = net['labels'][19]
x0, y0, x1, y1 = sb[:4]
ins = P['scaleInset']
bar = [[[x0 + ins, y0 + 1.5], [x1 - ins, y0 + 1.5], [x1 - 1.5, y1 - 1.5], [x0 + 1.5, y1 - 1.5], [x0 + ins, y0 + 1.5]],
       [[(x0 + x1) / 2, y0 + 1.5], [(x0 + x1) / 2, y1 - 1.5]]]
systems['scale'] = {'type': 'strokes', 'paths': bar, 'width': 3.0, 'color': '#131313', 'cap': 'butt', 'join': 'miter'}
doc = {
    'name': '2601514-phobos-net',
    'ref': 'arena-2601514',
    'label': P['label'],
    'source': [
        'reference: the net outline (traced from the poster, measure/net.py), its red and orange edge runs, the dots and label boxes',
        'reference: the black graticule and the magenta route, traced to centre lines (tools/trace.py --dark)',
    ],
    'width': W, 'height': H, 'fps': 1, 'loop': 1, 'seed': 5,
    'background': [1, 1, 1],
    'systems': systems,
    'post': P['post'],
    'display': {'flat': True},
}
json.dump(doc, open(os.path.join(PIECE, 'piece.json'), 'w'), indent=1)
print('written piece.json with', len(systems), 'systems,', len(dots), 'dots')
