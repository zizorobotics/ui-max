"""arena-6854185 (1957 Disney chart): writes piece.json from measured.json (measure.py) and the captured hand.
python sketches/score-diagram/6854185-disney-chart/build.py   (from the repo root)

The process: a draughtsman's chart in pen on cream stock. Every ruled line (boxes, arrows) is a pen stroke at its traced
place, arrowheads where the trace finds a head; every verb phrase is written by the chart's own captured hand
(hands/tests/disney-chart.json, its F dropped so F comes from the base style: the capture wrote F as L) on the phrase's
measured unturned box, turned to its arrow; the box titles by the same hand, larger and heavier; the marquee's bulbs as
small rings; 'Disneyland' in a bold italic serif stand-in. Drawn as white coverage on black, then `paper` lays it on the
cream sheet. The studio's cartoon spot drawings are not drawn (blank perches: characters are never copied).
"""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
M = json.loads((HERE / 'measured.json').read_text(encoding='utf-8'))
SRC = ROOT / 'collection' / 'arena' / 'diagrams-of-thought' / '6854185-1957-walt-disney-flywheel' / 'original.jpg'
g = np.asarray(Image.open(SRC).convert('L'), np.float64) / 255.0
H, W = g.shape
ink = g < 0.5

# the hand, its broken letters removed so the base style (set to the hand's lines) writes them: F was captured as an
# L, V as a C, I and J as specks, K and L as fragments (round 1's render)
hand = json.loads((ROOT / 'hands' / 'tests' / 'disney-chart.json').read_text(encoding='utf-8'))
for ch in 'FVIJKLN.-':      # round 4: N wrote as H under a heavy pen, '.' and '-' as raised dashes
    hand['letters'].pop(ch, None)
(HERE / 'disney-chart.json').write_text(json.dumps(hand), encoding='utf-8')

# where the cartoon spots, the box titles and the marquee's lettering are: no ruled lines are taken from there
SPOTS = [(40, 0, 100, 52), (712, 5, 775, 50), (1028, 60, 1115, 252), (636, 125, 705, 215), (358, 198, 415, 268),
         (512, 250, 565, 312), (935, 278, 1002, 328), (985, 382, 1045, 472), (818, 565, 875, 640), (1062, 562, 1122, 642),
         (172, 645, 255, 702), (265, 675, 325, 728), (545, 675, 605, 752), (730, 675, 795, 735), (735, 735, 795, 805),
         (612, 862, 668, 962), (955, 855, 1055, 945), (745, 955, 805, 1025)]
TITLES = [
    ('TV', (64, 45, 116, 80), 4.2), ('MUSIC', (922, 57, 1001, 86), 3.4), ('16mm', (534, 158, 588, 182), 2.6),
    ('FILMS', (532, 180, 601, 202), 2.4), ('TV COMMERCIALS', (127, 119, 290, 143), 2.2), ('BUSINESS FILMS', (161, 162, 294, 185), 2.2),
    ('CREATIVE TALENT of STUDIO', (413, 364, 703, 393), 2.6), ('THEATRICAL FILMS', (417, 390, 694, 422), 1.4),
    ('RE-ISSUES', (516, 453, 616, 479), 2.0), ('DISTRIBUTION CO.', (702, 451, 842, 477), 2.0),
    ('MERCHANDISE', (51, 703, 222, 729), 2.8), ('LICENSING', (71, 726, 202, 750), 2.8),
    ('PUBLICATIONS', (934, 648, 1112, 675), 2.8), ('(BOOKS & COMIC BOOKS)', (930, 672, 1134, 695), 2.1),
    ('WALT DISNEY', (913, 726, 1014, 744), 1.9), ('MAGAZINE', (905, 740, 1024, 765), 2.8),
    ('COMIC STRIPS', (887, 951, 1061, 981), 2.8), ('ART CORNER', (641, 994, 748, 1018), 2.0), ('SHOPS', (663, 1017, 724, 1039), 2.0),
]
MARQUEE = (396, 348, 724, 442)


def inside(x, y, boxes, pad=0):
    return any(a - pad <= x <= c + pad and b - pad <= y <= d + pad for a, b, c, d in boxes)


def ink_box(region):
    """the union of the ink components that lie wholly inside region (letters, not the box's own rules)"""
    x0, y0, x1, y1 = region
    sub = ink[y0:y1, x0:x1]
    lab, n = ndi.label(sub, structure=np.ones((3, 3), bool))
    box = None
    for k, sl in enumerate(ndi.find_objects(lab), start=1):
        ys, xs = sl
        if ys.start == 0 or xs.start == 0 or ys.stop == sub.shape[0] or xs.stop == sub.shape[1]:
            continue
        if (lab[sl] == k).sum() < 6:
            continue
        b = (x0 + xs.start, y0 + ys.start, x0 + xs.stop, y0 + ys.stop)
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    return box


doc = {
    'name': '6854185-disney-chart', 'width': W, 'height': H, 'fps': 30, 'loop': 0, 'seed': 3,
    'params': {
        'pen': {'value': 1.8, 'min': 0.5, 'max': 4, 'step': 0.05},
        'hand': {'value': 1.75, 'min': 0.5, 'max': 4, 'step': 0.05},
        'cap': {'value': 12.4, 'min': 6, 'max': 20, 'step': 0.1},
        'soft': {'value': 0.2, 'min': 0, 'max': 2, 'step': 0.05},
    },
    'background': [0, 0, 0],
    'systems': {},
    'post': [['paper', {'tone': '#d2cec0', 'ink': '#2f3129', 'fibre': 0.25, 'vignette': 0, 'bleed': 0.2, 'noise': 0.012,
                        'skew': 0, 'seed': 7}], ['blur', {'radius': '$soft'}]],
    'display': {'flat': True},
}
S = doc['systems']

# arrowheads: filled triangles are the ink that survives an erosion of the 2 px pen (outside the spots and titles)
core = ndi.binary_erosion(ink, np.ones((3, 3), bool))
hl, hn = ndi.label(core)
HEADS = []
for k, sl in enumerate(ndi.find_objects(hl), start=1):
    area = int((hl[sl] == k).sum())
    if area < 5 or area > 60:
        continue
    yy, xx = np.nonzero(hl[sl] == k)
    hx, hy = float(xx.mean() + sl[1].start + 0.5), float(yy.mean() + sl[0].start + 0.5)
    if inside(hx, hy, SPOTS) or inside(hx, hy, [t[1] for t in TITLES], pad=2) or inside(hx, hy, [(462, 915, 615, 968)]):
        continue
    HEADS.append((hx, hy))


def head_at(ex, ey, ux, uy):
    """a head blob just inside this end of a segment (within 11 px along it, 3.5 px across)"""
    for hx, hy in HEADS:
        dx, dy = hx - ex, hy - ey
        s, t = dx * ux + dy * uy, -dx * uy + dy * ux
        if -3 <= s <= 11 and abs(t) <= 3.5:
            return True
    return False


# the ruled lines, from the trace, outside the spots and the lettered titles
rules = []
for x0, y0, x1, y1, wd, heads in M['rules']:
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    if inside(mx, my, SPOTS) or inside(mx, my, [t[1] for t in TITLES], pad=-2):
        continue
    L = math.hypot(x1 - x0, y1 - y0)
    if L < 26:
        continue
    rules.append({'points': [[x0, y0], [x1, y1]]})

# each head blob is laid on the line it sits on, pointing to that line's nearer end: a short stroke ending in a filled head
heads = []
for hx, hy in HEADS:
    best = None
    for r in rules:
        (x0, y0), (x1, y1) = r['points']
        L = math.hypot(x1 - x0, y1 - y0)
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        s, t = (hx - x0) * ux + (hy - y0) * uy, -(hx - x0) * uy + (hy - y0) * ux
        if -12 <= s <= L + 12 and abs(t) <= 3.5 and (best is None or abs(t) < best[0]):
            best = (abs(t), ux, uy, s, L)
    if best is None:
        continue
    _, ux, uy, s, L = best
    if s < L / 2:
        ux, uy = -ux, -uy           # the head points to the start
    tx, ty = hx + 4.0 * ux, hy + 4.0 * uy
    heads.append({'points': [[round(tx - 9 * ux, 2), round(ty - 9 * uy, 2)], [round(tx, 2), round(ty, 2)]], 'arrow': 'end'})
rules += heads
print(len(HEADS), 'head blobs;', len(heads), 'heads laid on lines')
S['rules'] = {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'cap': 'round', 'join': 'round', 'width': '$pen',
              'arrowSize': 9, 'arrowAngle': 22, 'arrowFill': True, 'seed': 2, 'tremor': {'amp': 0.45, 'wavelength': 110, 'jitter': 0.3},
              'paths': rules}

# the boxes, ruled with the same pen (measured off the gridded picture; the trace misses edges that letters touch)
BOXES = [(42, 32, 154, 104), (124, 118, 288, 148), (152, 162, 292, 186), (527, 151, 608, 209), (910, 42, 1024, 106),
         (398, 350, 722, 440), (516, 452, 620, 481), (700, 452, 854, 480), (36, 698, 250, 760), (922, 640, 1132, 702),
         (892, 722, 1046, 770), (866, 936, 1089, 1000), (402, 905, 684, 982), (618, 988, 776, 1038)]
# the short hangers between boxes and the one curved arrow the straight-line trace cannot follow (COMIC STRIPS up to
# PUBLICATIONS), read off the gridded picture
EXTRA = [{'points': [[167, 104], [167, 118]]}, {'points': [[186, 148], [186, 162]]},
         {'points': [[970, 702], [970, 722]]}, {'points': [[981, 702], [981, 722]]},
         {'points': [[1037, 944], [1060, 862], [1083, 788], [1104, 712]], 'smooth': 'smooth', 'arrow': 'end'}]
S['boxes'] = {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'cap': 'round', 'join': 'miter', 'width': '$pen', 'seed': 4,
              'tremor': {'amp': 0.2, 'wavelength': 120, 'jitter': 0.2}, 'arrowSize': 9, 'arrowAngle': 22, 'arrowFill': True,
              'paths': [{'points': [[a, b], [c, b], [c, d], [a, d]], 'closed': True} for a, b, c, d in BOXES] + EXTRA}

# the cartoon spots: never the studio's characters; a stand-in doodle of the same size and ink in each perch (a small
# hand-drawn head over a looping scribble), so the chart keeps its rhythm of little drawings
doodles = []
for k, (a, b, c, d) in enumerate(SPOTS):
    w_, h_ = c - a, d - b
    r = min(w_, h_)
    cx = (a + c) / 2
    doodles.append({'shape': 'handCircle', 'center': [round(cx, 1), round(b + 0.3 * h_, 1)], 'radius': round(0.15 * r, 1), 'seed': 80 + k})
    doodles.append({'shape': 'scribble', 'center': [round(cx, 1), round(b + 0.66 * h_, 1)], 'radius': round(0.26 * r, 1),
                    'loops': 9, 'seed': 90 + k})
S['spots'] = {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'cap': 'round', 'join': 'round', 'width': 1.3, 'opacity': 0.9,
              'generate': doodles}

# the marquee's bulbs: the small round marks along its border
lab, n = ndi.label(ink, structure=np.ones((3, 3), bool))
bulbs = []
mx0, my0, mx1, my1 = MARQUEE
for k, sl in enumerate(ndi.find_objects(lab), start=1):
    ys, xs = sl
    h_, w_ = ys.stop - ys.start, xs.stop - xs.start
    if max(h_, w_) > 8 or (lab[sl] == k).sum() < 4:
        continue
    cx, cy = (xs.start + xs.stop) / 2, (ys.start + ys.stop) / 2
    on_border = (mx0 - 2 <= cx <= mx1 + 2 and my0 - 2 <= cy <= my1 + 2) and (
        cx < mx0 + 14 or cx > mx1 - 14 or cy < my0 + 14 or cy > my1 - 14)
    if on_border:
        bulbs.append({'shape': 'circle', 'center': [round(cx, 1), round(cy, 1)], 'radius': 2.1})
S['bulbs'] = {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'width': 1.2, 'generate': bulbs}

# the verb phrases, written by the chart's hand on their measured boxes, turned to their arrows
items = []
for k, ph in enumerate(M['written']):
    cx, cy = ph['centre']
    L = ph['box'][2] - ph['box'][0]
    items.append({'shape': 'text', 'text': ph['text'], 'hand': 'file:disney-chart.json', 'box': [round(cx - L / 2, 2), round(cy - 6.2, 2), round(cx + L / 2, 2), round(cy + 6.2, 2)],
                  'angle': ph['angle'], 'seed': 20 + k})
S['phrases'] = {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'cap': 'round', 'join': 'round', 'width': '$hand', 'generate': items}

# the box titles: the same hand, larger and heavier, each on its ink box
titles = []
for k, (text, region, pen) in enumerate(TITLES):
    b = ink_box(region) or region
    titles.append({'shape': 'text', 'text': text, 'hand': 'file:disney-chart.json', 'box': [float(v) for v in b], 'width': pen, 'seed': 60 + k})
S['titles'] = {'type': 'strokes', 'color': [1, 1, 1], 'blend': 'max', 'cap': 'round', 'join': 'round', 'width': 2.4, 'generate': titles}

# 'Disneyland' is the park's own script: a bold italic serif stands in; the copyright line is set small
dl = ink_box((455, 915, 615, 968)) or (462, 922, 608, 962)
S['disneyland'] = {'type': 'glyphs', 'text': 'Disneyland', 'font': 'italic 700 60px Georgia', 'box': [float(v) for v in dl], 'color': '#ffffff'}
S['copy1'] = {'type': 'glyphs', 'text': '© Copyright  1957', 'font': '400 30px Arial', 'box': [76, 1009, 152, 1018], 'color': '#ffffff', 'opacity': 0.85}
S['copy2'] = {'type': 'glyphs', 'text': 'WALT DISNEY PRODUCTIONS', 'font': '400 30px Arial', 'box': [54, 1020, 188, 1029], 'color': '#ffffff', 'opacity': 0.85}

doc['source'] = [
    'reference: the ruled lines traced by measure.py (a Hough transform of the non-lettering ink), with heads where the trace finds them',
    'reference: every phrase and title transcribed; each phrase placed on its unturned box measured from its lettering marks (measure.py, phrases.json)',
    'stand-ins: the cartoon spot drawings are left out; Disneyland in Georgia bold italic; F from the hand\'s base style',
]
doc['derivedFrom'] = {'name': 'taste-rings-hands', 'edits': ['rebuilt: traced rules, the captured Disney hand on measured turned boxes, cream paper']}
doc['ref'] = 'arena-6854185'
(HERE / 'piece.json').write_text(json.dumps(doc, indent=1, ensure_ascii=False), encoding='utf-8')
print('wrote piece.json:', len(rules), 'rules,', len(bulbs), 'bulbs,', len(items), 'phrases,', len(titles), 'titles')
