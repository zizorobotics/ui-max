"""Write piece.json for arena-174106 from the measurements (measure.py). Px are the reference's own (600 x 792)."""
import json
import os

here = os.path.dirname(os.path.abspath(__file__))
piece_dir = os.path.dirname(here)

INK = '#101111'      # the blocks
TYPE = '#010101'     # black type on white windows
PAPER = '#f0f0f0'    # the sheet, white bands and white type
GROT = '700 200px Arial'
MONO = '700 200px Consolas'
SMALL = '700 100px Consolas'   # advance 55 px, cap ~64 px: letterSpacing below in these font px
GROT_BIG = '700 400px Arial'   # a finer distance field: a 5 px outline from the 200 px atlas ripples


def r2(v):
    return round(v, 2)


def box(x0, y0, x1, y1, fill):
    return {'shape': 'box', 'rect': [r2(x0), r2(y0), r2(x1 - x0), r2(y1 - y0)], 'fill': fill}


def glyph(text, b, color, font=GROT, rotate=0, spacing=0, into='poster', bold=0):
    """bold w: a centred outline of w px in the fill colour adds w to every stroke (the reference's cut is heavier than
    the stand-in font); the box shrinks by w/2 so the ink still lands on the measured box."""
    if bold:
        b = [b[0] + bold / 2, b[1] + bold / 2, b[2] - bold / 2, b[3] - bold / 2]
    g = {'type': 'glyphs', 'text': text, 'font': font, 'box': [r2(v) for v in b], 'color': color, 'into': into}
    if bold:
        g['outline'] = bold
        g['outlineColor'] = color
        if font == GROT_BIG:
            g['spread'] = 24   # atlas px: the default reach ignores the box fit's scale-down and clips the outline
    if rotate:
        g['rotate'] = rotate
    if spacing:
        g['letterSpacing'] = spacing
    return g


def turned(screen_box, rotate):
    """A box measured on screen for text turned by +-90 deg -> the unturned box about the same centre."""
    x0, y0, x1, y1 = screen_box
    cx, cy, w, h = (x0 + x1) / 2, (y0 + y1) / 2, y1 - y0, x1 - x0
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]


systems = {}

# ---- A: ALLE TAGE. Seven black cards stacked toward the lower right (step ~19.4, 4.85), each with a white band of half a
#      step hugging the card in front; inside the front card, seven nested frames anchored at its lower-right corner.
R = [291.37, 310.84, 330.24, 349.48, 368.96, 388.31, 407.67]          # right edges, front (0) to back (6)
B = [249.85, 254.69, 259.73, 264.37, 269.14, 274.01, 278.92]          # bottoms
T = [36.0 + 4.83 * k for k in range(7)]                               # tops (card 6 measured at 64.99)
L = [39.0 + 19.38 * k for k in range(7)]                              # lefts (hidden but for the front card)
WS = [None, 301.24, 320.48, 340.01, 359.47, 378.72, 398.02]           # where card k's black bar starts (white band ends)
WB = [None, 252.17, 257.28, 262.10, 266.94, 271.76, 276.52]           # where card k's bottom line starts
cards = []
for k in range(6, -1, -1):
    cards.append(box(L[k], T[k], R[k], B[k], INK))
    if k > 0:   # the white band of the card in front of k
        cards.append(box(L[k - 1], T[k - 1], WS[k], WB[k], PAPER))
xw = [90.24, 109.48, 128.96, 148.31, 167.67, 186.97, 206.42]
xb = [100.01, 119.47, 138.72, 158.02, 177.42, 196.98]
yw = [87.24 + 4.83 * k for k in range(7)]
X1, Y1 = 240.1, 198.42
for k in range(7):
    cards.append(box(xw[k], yw[k], X1, Y1, PAPER))
    if k < 6:
        cards.append(box(xb[k], yw[k] + 2.52, X1, Y1, INK))
systems['alle'] = {'type': 'shape', 'shapes': cards, 'into': 'poster'}
systems['alle-top'] = glyph('ALLE', [89.8, 58.7, 240.6, 64.0], PAPER, SMALL, 0, 541)
systems['alle-bottom'] = glyph('ALLE', [89.9, 221.8, 241.0, 227.0], PAPER, SMALL, 180, 541)
systems['tage-left'] = glyph('TAGE', turned([61.7, 86.9, 67.0, 200.3], -90), PAPER, SMALL, -90, 373)
systems['tage-right'] = glyph('TAGE', turned([263.6, 86.8, 269.2, 200.1], 90), PAPER, SMALL, 90, 373)
systems['one'] = glyph('1', [215.7, 127.4, 227.1, 153.1], TYPE)
systems['four'] = glyph('4', [211.9, 160.9, 230.7, 186.3], TYPE)

# ---- B: the "2" card: a black slab with three white windows
systems['two-card'] = {'type': 'shape', 'into': 'poster', 'shapes': [
    box(417.42, 64.99, 538.69, 279.04, INK),
    box(427.02, 74.60, 529.05, 97.17, PAPER),
    box(427.02, 106.84, 529.05, 237.36, PAPER),
    box(427.02, 246.98, 529.05, 269.42, PAPER)]}
systems['editionen-top'] = glyph('EDITIONEN', [433.9, 83.2, 519.2, 88.4], TYPE, SMALL, 180, 66)
systems['two'] = glyph('2', [439.5, 117.6, 517.5, 227.3], TYPE)
systems['editionen-bottom'] = glyph('EDITIONEN', [433.8, 254.9, 519.2, 260.6], TYPE, SMALL, 0, 66)

# ---- C: KUNST shrinking down a funnel
systems['funnel'] = {'type': 'shape', 'into': 'poster', 'shapes': [
    {'shape': 'polygon', 'fill': INK, 'points': [[59.93, 287.26], [308.58, 287.26], [308.58, 443.1], [234.61, 679.05],
                                                 [136.21, 679.05], [59.93, 444.2]]}]}
# the K lies on its back (stem along the top), drawn from its measured edges: Arial's K is lighter and its leg sits lower.
# stem y 296.88..335.07; leg edges slope -0.544 / -0.547 through (150, 353.95) / (150, 400.11), cut at x 69.78;
# arm edges slope 0.74 through (230, 344.15) / (230, 392.08), cut at x 298.76; the leg branches off the arm.
systems['K'] = {'type': 'shape', 'into': 'poster', 'fill': PAPER, 'shapes': [
    box(69.7, 296.88, 299.1, 335.07, PAPER),
    {'shape': 'polygon', 'points': [[184.7, 335.07], [69.78, 397.56], [69.78, 444.0], [239.5, 351.2], [217.7, 335.07]]},
    {'shape': 'polygon', 'points': [[217.7, 335.07], [298.76, 395.0], [298.76, 442.96], [166.4, 345.1], [184.7, 335.07]]}]}
# stems measured: U 21.2 px (Arial Bold 17.2), N 8.5 (7.1): a heavier grotesk
systems['U'] = glyph('U', [149.9, 426.0, 218.4, 528.4], PAPER, GROT_BIG, bold=5.3)
systems['N'] = glyph('N', [168.9, 551.9, 199.2, 598.4], PAPER, GROT_BIG, bold=1.8)
systems['S'] = glyph('S', [174.5, 616.8, 194.1, 644.1], PAPER, GROT_BIG, bold=1.4)
systems['T'] = glyph('T', [182.0, 658.0, 185.9, 662.5], PAPER)

# ---- E: the address sunk in a bar of nested frames
bar = [[59.93, 688.02, 308.20, 755.0], [72.29, 691.39, 296.09, 752.0], [83.31, 694.35, 284.82, 748.76],
       [93.46, 696.90, 274.76, 746.20], [102.61, 699.60, 265.73, 743.69], [110.80, 701.73, 257.76, 741.41],
       [117.98, 703.76, 250.09, 739.37], [124.59, 705.18, 243.78, 737.88], [130.03, 706.90, 238.08, 736.15]]
systems['bar'] = {'type': 'shape', 'into': 'poster',
                  'shapes': [box(*b, INK if k % 2 == 0 else PAPER) for k, b in enumerate(bar)]}
systems['address'] = glyph('WWW.ARTFLASH.DE', [140.6, 718.6, 227.1, 724.2], PAPER, SMALL, 0, 13)

# ---- F: KEINE ZEIT MUSS KUNST KAUFEN, each word spread over the square's width
systems['grid'] = {'type': 'shape', 'into': 'poster', 'shapes': [box(319.48, 512.93, 561.74, 755.0, INK)]}
rows = [
    ('KEINE', 524.7, 551.0, [(330.6, 351.1), (381.8, 398.3), (432.8, 448.0), (482.8, 500.1), (533.7, 550.3)]),
    ('ZEIT', 572.9, 599.2, [(329.9, 349.1), (399.0, 415.3), (466.8, 482.1), (532.5, 551.5)]),
    ('MUSS', 620.7, 648.1, [(329.9, 349.1), (398.1, 416.1), (464.9, 484.3), (532.5, 552.1)]),
    ('KUNST', 668.9, 696.4, [(330.6, 351.0), (380.9, 398.8), (431.9, 449.5), (481.7, 501.1), (532.3, 551.3)]),
    ('KAUFEN', 718.5, 745.1, [(330.5, 351.0), (368.9, 391.1), (411.6, 429.4), (452.9, 470.0), (493.2, 510.0), (533.5, 550.8)]),
]
for word, y0, y1, xs in rows:
    for k, (ch, (x0, x1)) in enumerate(zip(word, xs)):
        # strokes measured 4.9-5.6 px against Consolas Bold's 4.0-4.9: bold 0.8
        systems[f'{word.lower()}-{k}'] = glyph(ch, [x0, y0, x1, y1], PAPER, MONO, bold=0.8)

# ---- D: the hexagon tunnel, drawn into its own layer so the cut can turn it: six rings, each 0.81 of the last
#      (a tunnel seen down its axis), the ring 0.1 of its radius, and a solid core with JETZT
C0 = [440.5, 395.5]
outer = [124.98, 101.09, 81.96, 66.42, 53.70, 43.66]
inner = [112.57, 91.32, 73.63, 59.87, 48.47, 39.48]
hexes = []
for ro, ri in zip(outer, inner):
    hexes.append({'shape': 'ngon', 'n': 6, 'at': C0, 'r': ro, 'rotate': 30, 'fill': INK})
    hexes.append({'shape': 'ngon', 'n': 6, 'at': C0, 'r': ri, 'rotate': 30, 'fill': PAPER})
hexes.append({'shape': 'ngon', 'n': 6, 'at': C0, 'r': 35.36, 'rotate': 30, 'fill': INK})
systems['hexagon'] = {'type': 'shape', 'shapes': hexes, 'into': 'hex'}
systems['jetzt'] = glyph('JETZT', [418.1, 392.5, 463.1, 397.8], PAPER, SMALL, 0, 70, into='hex')

# ---- the cut: 5 s of poster, a blank, the hexagon alone turning a quarter each frame for three turns, a blank
F = 'mod(frame, 64)'
systems['cut'] = {
    'type': 'shader', 'blend': 'opaque',
    'inputs': {'poster': '@poster', 'hex': '@hex'},
    'params': {
        'paper': 0.9412,
        'soften': 0.04,
        'poster': {'driver': 'expr', 'expr': f'{F} < 50 ? 1 : 0'},
        'show': {'driver': 'expr', 'expr': f'{F} < 50 ? 1 : ({F} < 51 ? 0 : ({F} < 63 ? 1 : 0))'},
        'turn': {'driver': 'expr', 'expr': f'{F} < 51 ? 0 : mod({F} - 51, 4)'},
        'centre': C0,
    },
    'fs': 'file:cut.wgsl',
}

doc = {
    'name': 'flat-editorial-174106',
    'ref': 'arena-174106',
    'width': 600, 'height': 792, 'fps': 10, 'loop': 64, 'seed': 174106,
    'frames': '49:64',
    'background': PAPER,
    'systems': systems,
    'display': {'flat': True},
}
with open(os.path.join(piece_dir, 'piece.json'), 'w', encoding='utf-8') as f:
    json.dump(doc, f, indent=1)
print('systems', len(systems), 'shapes', sum(len(s.get('shapes', [])) for s in systems.values()))

# ---- the recipe: the same document, its shader as the recipe's own file, the scores of the last capture
import sys
if 'recipe' in sys.argv[1:]:
    import copy
    import shutil
    root = os.path.abspath(os.path.join(piece_dir, '..', '..', '..'))
    rdir = os.path.join(root, 'recipes', 'editorial-poster')
    key = 'kunst-tunnels'
    os.makedirs(os.path.join(rdir, key), exist_ok=True)
    shutil.copyfile(os.path.join(piece_dir, 'cut.wgsl'), os.path.join(rdir, key, 'cut.wgsl'))
    m = json.load(open(os.path.join(piece_dir, 'renders', 'metrics.json'), encoding='utf-8'))
    names = ['overall', 'ink', 'cover', 'detail', 'scale', 'motion', 'radial', 'layout', 'palette', 'fg', 'edges',
             'orientation', 'colour', 'strokes', 'grain', 'spin', 'region']
    metrics = {k: round(float(m[k] if k == 'overall' else m[k]['sim']), 3) for k in names if k in m}
    r = copy.deepcopy(doc)
    r['name'] = key
    r.pop('ref', None)
    r.pop('frames', None)
    r['systems']['cut']['fs'] = f'file:{key}/cut.wgsl'
    r['recipe'] = {
        'family': 'editorial-poster',
        'vibe': ['flat editorial'],
        'reference': 'arena-174106',
        'note': ("A sale poster (KUNST, 2013) as six black blocks on pale grey, each setting its words by its own rule, every "
                 "edge measured off the gif. Tunnels are nested outlines: the hexagon is six rings each 0.81 of the last "
                 "(ring 0.1 of its radius) round a solid core (a tunnel seen down its axis); the ALLE TAGE card is a stack "
                 "of seven black cards stepping (19.4, 4.85) px, each with a white band of half a step, and inside it seven "
                 "frames anchored at the lower-right corner ending in the 14 box; the address bar is nine nested rectangles. "
                 "The K lying on its back is three polygons from its measured edges (Arial's K is lighter and its leg sits "
                 "lower); every other letter is a glyph fitted to its measured ink box (Arial Bold, Consolas Bold for the "
                 "mono grid and the spaced small caps), with an outline in the fill colour where the original's strokes are "
                 "heavier. Everything draws into two layers and one shader system is the gif's edit: 5 s of poster, a "
                 "blank, the hexagon alone turning a quarter per frame for three turns (measured offsets), a blank (fps 10, "
                 "loop 64; frames 49-63 line up with the gif's 15). The same shader lays coverage on in display values (the "
                 "gif's half-covered pixel is grey 128) and softens by a 3-tap [0.04, 0.92, 0.04] filter, as the export did. "
                 "By eye: a near facsimile; the 2 and the grid letters are stand-in faces, the U's corners slightly round."),
        'verified': '2026-11-04',
        'metrics': metrics,
        'rounds': 6,
        'derivedFrom': None,
        'comparer': 'region map (day 3)',
        'capture': {'frames': '49:64'},
    }
    with open(os.path.join(rdir, key + '.json'), 'w', encoding='utf-8') as f:
        json.dump(r, f, indent=1)
    print('recipe', os.path.join(rdir, key + '.json'), metrics)
