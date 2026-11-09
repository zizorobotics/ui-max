"""arena-195585 (paper-ink-2): Xenakis' Pithoprakta graph (bars 52-59) under its printed caption. Run from the project root:
python tools/trace.py collection/arena/graphic-notation/195585-url-10-jpeg/original.jpg sketches/score-diagram/195585-pithoprakta/drawing.path --dark --exclude 0,0,500,40 --speck 3 --level 0.18 --spur 3
python sketches/score-diagram/195585-pithoprakta/measure/segments.py collection/arena/graphic-notation/195585-url-10-jpeg/original.jpg sketches/score-diagram/195585-pithoprakta/segments.json
python sketches/score-diagram/195585-pithoprakta/build.py
Everything is white ink coverage on black (max blend), then paper lays it on a white sheet:
- the graph paper: major rules every 53.4 px (verticals from x 2.6, horizontals from y 50.1), minor every 10.68 px, faint;
- the glissandi: the straight segments found on the scan (segments.json) plus a seeded cloud where the scan's ink is not
  yet matched (the knots), one strokes system, a fine pen;
- the handwriting zones: the scan's skeleton chains (drawing.path, kept only inside HAND) at the scan's pen;
- the two caption lines: Times New Roman (italic where the print is) on measured word boxes.
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))

PEN = 1.27          # the traced lines' pen: trace.py's ink area / length at --level 0.25 (0.5 lost the hairlines: 0.41x ink)
PEN_INK = 1.0
MAJOR = {'width': 0.6, 'opacity': 0.06}
MINOR = {'width': 0.5, 'opacity': 0.025}
X0, Y0, P = 2.6, 50.1, 53.4
BLEED = 0.1
BLUR = 0.25

LINE1 = [  # text, box, italic
    ('Pithoprakta', [109.59, 13.95, 164.03, 25.1], True),
    ('(1955-56),', [166.96, 14.57, 215.25, 24.18], False),
    ('mesures', [219.73, 16.76, 256.3, 23.06], False),
    ('52-59', [259.96, 14.58, 286.14, 23.03], False),
    (':', [290.73, 16.87, 292.06, 23.02], False),
    ('graphique', [295.89, 13.95, 341.37, 25.16], False),
    ('de', [344.9, 14.58, 355.07, 23.04], False),
    ('Xenakis', [358.8, 13.97, 396.05, 23.05], False),
]
ITALIC2 = {'Musique.', 'Architecture,'}
line2 = json.load(open(os.path.join(HERE, 'measure', 'caption2.out.json'), encoding='utf-8'))

SEG_PEN = 0.9       # the glissando segments' pen (measure/segments.py; 1.25 with the fill: strokes 1.69x the scan's)
SEG_GAIN = 1.2     # per-segment opacity = clip(mean darkness x gain, SEG_MIN, 1)
SEG_MIN = 0.5
# handwriting zones (x0, y0, x1, y1): there the skeleton chains of tools/trace.py draw, elsewhere the straight segments
HAND = [(0, 40, 58, 277), (58, 40, 500, 94), (365, 114, 426, 149)]


def in_hand(x, y):
    return any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in HAND)


def minor_rule(s):
    (x1, y1), (x2, y2) = s['p']
    if abs(y2 - y1) <= 0.03 * abs(x2 - x1):
        r = ((y1 + y2) / 2 - Y0) / (P / 5)
        return abs(r - round(r)) * P / 5 <= 1.0
    if abs(x2 - x1) <= 0.03 * abs(y2 - y1):
        r = ((x1 + x2) / 2 - X0) / (P / 5)
        return abs(r - round(r)) * P / 5 <= 1.0
    return False


segs = json.load(open(os.path.join(HERE, 'segments.json'), encoding='utf-8'))
seg_paths = []
for s in segs:
    (x1, y1), (x2, y2) = s['p']
    if in_hand((x1 + x2) / 2, (y1 + y2) / 2) or minor_rule(s):
        continue
    seg_paths.append({'points': s['p'], 'opacity': round(min(1.0, max(SEG_MIN, s['ink'] * SEG_GAIN)), 3)})
traced_count = len(seg_paths)

# the seeded cloud: where the scan still holds ink the traced segments do not (dense knots the detector cannot split),
# segments are thrown with the slope and length of the traced segments nearby, until the deficit is mostly filled
FILL = True
FILL_MAX, FILL_SIGMA, FILL_LEFT, FILL_INK = 1600, 3.0, 0.25, 0.55  # 0.12 / 0.75: 1.28x the scan's ink (paper + blur
                                                                      # print darker than this raster estimate)
if FILL:
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy import ndimage as ndi
    ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
    g = np.asarray(Image.open(os.path.join(ROOT, 'collection', 'arena', 'graphic-notation', '195585-url-10-jpeg',
                                           'original.jpg')).convert('L')).astype(np.float64)
    H_, W_ = g.shape
    dref = np.clip((np.percentile(g, 75) - g) / 240.0, 0, 1)
    # the graph paper's own rules are not pen ink: clear them from the scan's darkness before measuring the deficit
    yy, xx = np.mgrid[0:g.shape[0], 0:g.shape[1]]
    for p, x0, y0, reach in ((P, X0, Y0, 1.2), (P / 5, X0, Y0, 0.7)):
        rx = np.abs(((xx + 0.5 - x0) / p) - np.round((xx + 0.5 - x0) / p)) * p
        ry = np.abs(((yy + 0.5 - y0) / p) - np.round((yy + 0.5 - y0) / p)) * p
        dref = np.where((rx <= reach) | (ry <= reach), np.minimum(dref, 0.15), dref)
    band = np.ones_like(dref, bool)
    band[:94] = False
    for x0, y0, x1, y1 in HAND:
        band[int(y0):int(y1) + 1, int(x0):int(x1) + 1] = False
    S = 4

    def raster(paths):
        im = Image.new('L', (W_ * S, H_ * S), 0)
        dr = ImageDraw.Draw(im)
        for p in paths:
            (a, b), (c, d) = p['points']
            dr.line([(a * S, b * S), (c * S, d * S)], fill=int(255 * p['opacity']), width=max(1, round(SEG_PEN * S)))
        return np.asarray(im.resize((W_, H_), Image.BOX)).astype(np.float64) / 255.0

    ref_blur = ndi.gaussian_filter(np.where(band, dref, 0), FILL_SIGMA)
    total = ref_blur[band].sum()
    mids = np.array([[(p['points'][0][0] + p['points'][1][0]) / 2, (p['points'][0][1] + p['points'][1][1]) / 2]
                     for p in seg_paths])
    angs = np.array([np.arctan2(p['points'][1][1] - p['points'][0][1], p['points'][1][0] - p['points'][0][0])
                     for p in seg_paths])
    lens = np.array([np.hypot(p['points'][1][0] - p['points'][0][0], p['points'][1][1] - p['points'][0][1])
                     for p in seg_paths])
    rng = np.random.default_rng(7)
    fill = []
    for batch in range(16):
        ours = ndi.gaussian_filter(np.where(band, raster(seg_paths + fill), 0), FILL_SIGMA)
        deficit = np.clip(ref_blur - ours, 0, None) * band
        left = deficit.sum() / total
        if left < FILL_LEFT or len(fill) >= FILL_MAX:
            break
        prob = (deficit ** 2).ravel()
        prob /= prob.sum()
        for idx in rng.choice(prob.size, size=100, p=prob):
            y, x = divmod(int(idx), W_)
            dist = np.hypot(mids[:, 0] - x, mids[:, 1] - y)
            near = np.argsort(dist)[:6]
            k = near[rng.integers(len(near))]
            a = angs[k] + np.radians(rng.normal(0, 4))
            L = float(np.clip(lens[k] * rng.uniform(0.6, 1.1), 6, 40))
            dx, dy = np.cos(a) * L / 2, np.sin(a) * L / 2
            fill.append({'points': [[round(x - dx, 2), round(y - dy, 2)], [round(x + dx, 2), round(y + dy, 2)]],
                         'opacity': FILL_INK})
    print('fill: %d seeded segments, deficit left %.2f' % (len(fill), left))
    seg_paths = seg_paths + fill

# the skeleton chains inside the handwriting zones
chains = []
raw = open(os.path.join(HERE, 'drawing.path'), encoding='utf-8').read().split('M')
for c in raw:
    nums = c.replace('L', ' ').replace('Z', ' ').split()
    if len(nums) < 4:
        continue
    pts = [[float(nums[i]), float(nums[i + 1])] for i in range(0, len(nums) - 1, 2)]
    if all(in_hand(x, y) for x, y in pts):
        chains.append('M ' + ' L '.join(f'{x:.2f} {y:.2f}' for x, y in pts))
open(os.path.join(HERE, 'hand.path'), 'w', encoding='utf-8').write('\n'.join(chains))

systems = {
    'minor': {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'width': MINOR['width'], 'opacity': MINOR['opacity'],
              'cap': 'butt', 'generate': [{'shape': 'grid', 'rect': [X0, Y0, P * 10, P * 5], 'rows': 25, 'cols': 50}]},
    'major': {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'width': MAJOR['width'], 'opacity': MAJOR['opacity'],
              'cap': 'butt', 'generate': [{'shape': 'grid', 'rect': [X0, Y0, P * 10, P * 5], 'rows': 5, 'cols': 10}]},
    'segments': {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'width': SEG_PEN, 'cap': 'round',
                 'paths': seg_paths},
    'hand': {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'width': PEN, 'opacity': PEN_INK,
             'cap': 'round', 'join': 'round', 'svg': ['file:hand.path']},
}
print(len(seg_paths), 'segments,', len(chains), 'hand chains')
n = 0
for text, box, it in LINE1 + [(w['text'], w['box'], w['text'] in ITALIC2) for w in line2]:
    n += 1
    systems[f'c{n:02d}'] = {'type': 'glyphs', 'text': text, 'box': box, 'color': '#ffffff', 'gamma': 'srgb',
                            'font': ('italic ' if it else '') + '400 40px "Times New Roman"'}

post = [['paper', {'tone': '#ffffff', 'ink': '#121212', 'fibre': 0, 'vignette': 0, 'bleed': BLEED, 'noise': 0.004,
                   'skew': 0, 'seed': 4}]]
if BLUR:
    post.append(['blur', {'radius': BLUR}])

piece = {
    'name': '195585-pithoprakta',
    'label': 'crossing glissando lines found as straight segments (a line-filter bank, grown along each line), the knots '
             'they cannot split filled by a seeded cloud thrown where the scan still holds ink',
    'width': 500, 'height': 277, 'fps': 30, 'loop': 0, 'seed': 11,
    'background': [0, 0, 0],
    'systems': systems,
    'post': post,
    'display': {'tonemap': 'none', 'exposure': 1, 'dither': 0},
    'note': 'paper & ink / process: a composer\'s pen graph on graph paper, photocopied and reproduced under a typeset '
            'caption. The grid is generated at the measured pitch (majors 53.4 px, minors a fifth), faint. Each glissando '
            'is one straight ruled segment: the segments the scan shows clearly are found by measure/segments.py (a bank '
            'of 9 px line filters every 3 degrees, pixels grouped by orientation, each group fitted and grown along its '
            'own line while the ink stays on it and off its sides); where lines pile into knots the detector cannot '
            'split, a seeded cloud of segments is thrown where the scan still holds ink the found ones do not, each with '
            'the slope and length of the found segments nearby, until three quarters of the deficit is filled. The '
            'handwriting (left labels, top notes, the circled alpha) is the scan\'s skeleton (tools/trace.py) redrawn '
            'with one round pen; the caption is Times on measured word boxes. Refuses: a free random cloud, colour.',
    'source': ['reference: 456 glissando segments found on the scan (measure/segments.py) and 900 seeded segments placed '
               'by the scan\'s remaining ink with the found slopes; the handwriting zones\' centre lines traced '
               '(tools/trace.py --dark --level 0.18); the grid\'s pitch and phase measured; the caption transcribed and '
               'set on measured word boxes'],
    'ref': 'arena-195585',
}
json.dump(piece, open(os.path.join(HERE, 'piece.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
print('wrote piece.json:', len(systems), 'systems')
