# Writes ../piece.json from the measured tower table: each tower a wall (pink above its split, sea-green below, or one
# grey for the far towers), a window grid as one repeated box (glass by a random palette, a pale frame as an inside
# stroke) and a sill line per floor; slots and the shaft as dark boxes with ledges. Run from the repo root:
#   python sketches/glitch-signal/6319988-tower-screen/work/build.py
import json

W, H = 1000, 667
here = 'sketches/glitch-signal/6319988-tower-screen'

# x0, x1, kind, split (y where pink turns green; None = one colour), floor phase
TOWERS = [
    (0, 40, 'farLight', None, 3),
    (40, 52, 'slot', None, 0),
    (52, 116, 'far', None, 9),
    (116, 156, 'salmon', 330, 5),
    (156, 216, 'farDark', None, 2),
    (216, 246, 'pier', 615, 0),
    (246, 320, 'near', 136, 6),
    (320, 350, 'corner', 295, 6),
    (350, 356, 'slot', None, 0),
    (356, 372, 'corner', 458, 3),
    (372, 390, 'corner', 300, 3),
    (390, 406, 'near', 150, 1),
    (406, 426, 'near', 272, 1),
    (426, 432, 'slot', None, 0),
    (432, 470, 'near', 320, 11),
    (470, 504, 'near', 176, 4),
    (504, 528, 'farDark', None, 7),
    (528, 562, 'shaft', None, 0),
    (562, 576, 'farDark', None, 7),
    (576, 590, 'corner', 285, 9),
    (590, 600, 'pier', 667, 0),
    (600, 608, 'corner', 285, 9),
    (608, 670, 'near', 112, 13),
    (670, 688, 'redslot', None, 0),
    (688, 745, 'near', 105, 2),
    (745, 760, 'corner', 275, 8),
    (760, 778, 'pier', 667, 0),
    (778, 792, 'corner', 275, 8),
    (792, 818, 'near', 300, 5),
    (818, 840, 'redslot', None, 0),
    (840, 848, 'near', 300, 5),
    (848, 928, 'nearDim', 145, 10),
    (928, 944, 'corner', 300, 4),
    (944, 980, 'pier', 667, 0),
    (980, 1000, 'corner', 306, 4),
]

KIND = {
    #            top wall    bottom wall  frame      glass palette                                        pitch [x, y]   window [w, h]  panes
    'near':     ('#a47f92', '#7f8c88', '#d9dfdc', ['#1f2523', '#262d2b', '#2a3836', '#1b1f1e', '#30403d', '#6c9894'], [12, 16.5], [11, 9.5], 2),
    'nearDim':  ('#86697a', '#5f6b66', '#a9b2ae', ['#1a221f', '#212a27', '#263432', '#171c1a'], [11, 16], [10, 8.5], 2),
    'corner':   ('#c98ca0', '#8d9d9c', '#e3e6e4', ['#3a2a31', '#2e3b38', '#41504c'], [8, 16.5], [6, 8.5], 1),
    'pier':     ('#b98390', '#8d9d9c', '#d8b5bf', ['#4f272c', '#43242a'], [10, 16.5], [5, 11], 1),
    'salmon':   ('#b46a6f', '#8a828c', '#d7c2c4', ['#37222a', '#40303a'], [9, 23], [7, 9], 1),
    'far':      ('#646168', '#646168', '#8d8b93', ['#2c2b2d', '#353033', '#3e3b40'], [8, 15], [6.5, 6.5], 1),
    'farLight': ('#73737e', '#73737e', '#9b9ca8', ['#45414a', '#3c3940', '#504c55'], [8, 15], [6.5, 6.5], 1),
    'farDark':  ('#535357', '#535357', '#77787f', ['#2c2b2d', '#323133', '#29282a'], [8, 14.5], [6.5, 6.5], 1),
}

shapes = []
seed = 3
for (x0, x1, kind, split, phase) in TOWERS:
    w = x1 - x0
    seed += 1
    if kind == 'slot':
        shapes.append({'shape': 'box', 'rect': [x0, 0, w, H], 'fill': '#2a1c1e'})
        continue
    if kind in ('redslot', 'shaft'):
        base, ledge, step, lh = ('#3c2224', '#8a5560', 17, 2.5) if kind == 'redslot' else ('#3d4143', '#59605f', 45, 3)
        shapes.append({'shape': 'box', 'rect': [x0, 0, w, H], 'fill': base})
        shapes.append({'shape': 'box', 'rect': [x0, 6, w, lh], 'fill': ledge,
                       'repeat': {'grid': [1, int(H / step) + 1], 'gap': [0, step]}})
        if kind == 'redslot':   # the dark balconies between the ledges
            shapes.append({'shape': 'box', 'rect': [x0 + 3, 9.5, w - 6, step - 6], 'fill': '#1f1112', 'opacity': 0.8,
                           'repeat': {'grid': [1, int(H / step) + 1], 'gap': [0, step]}})
        continue
    top, bot, frame, glass, pitch, win, panes = KIND[kind]
    if split is None or split >= H:
        shapes.append({'shape': 'box', 'rect': [x0, 0, w, H], 'fill': top})
    else:
        shapes.append({'shape': 'box', 'rect': [x0, 0, w, split], 'fill': top})
        shapes.append({'shape': 'box', 'rect': [x0, split, w, H - split], 'fill': bot})
    px, py = pitch
    ww, wh = win
    cols = max(1, int((w - 2) // px))
    sx = x0 + (w - cols * px) / 2 + (px - ww) / 2
    rows = int(H / py) + 2
    sy = phase - py
    # the window frames (pale), then the glass panes on a grid of panes per window (the mullion is the frame between)
    shapes.append({'shape': 'box', 'rect': [round(sx, 2), sy, ww, wh], 'fill': frame,
                   'repeat': {'grid': [cols, rows], 'gap': [px, py], 'jitter': {'opacity': 0.15}, 'seed': seed}})
    mull = 1.2   # the mullion between panes, px
    pw = (ww - 2.0 - mull * (panes - 1)) / panes
    for k in range(panes):   # one grid per pane position, so every window keeps its frame symmetric
        shapes.append({'shape': 'box', 'rect': [round(sx + 1.0 + k * (pw + mull), 2), sy + 1.2, round(pw, 2), wh - 2.2],
                       'fill': glass[0], 'palette': glass, 'paletteBy': 'random', 'seed': seed + 50 + k,
                       'repeat': {'grid': [cols, rows], 'gap': [px, py], 'seed': seed + 50 + k}})
    # the sill's shadow under each floor's windows
    shapes.append({'shape': 'box', 'rect': [x0, sy + wh + 0.5, w, 1.8], 'fill': '#000000', 'opacity': 0.45,
                   'repeat': {'grid': [1, rows], 'gap': [0, py]}})

doc = {
    'name': '6319988-tower-screen',
    'ref': 'arena-6319988',
    'label': 'windows as data: a frame grid plus one grid per pane position (symmetric mullions) and a sill grid per tower, on 35 measured tower columns split pink over sea-green',
    'note': 'signal & glitch / process: a long lens flattens a dense estate into one wall of repeated cells: each tower is a column with its own colour split (pink above, sea-green below), its own window pitch and depth (far towers greyer, smaller windows), split by dark recessed slots and red balcony slots; the photograph\'s haze and softness come after (blur, grade, grain). Refuses sky, ground, perspective and saturated colour.',
    'source': ['reference: measured tower x ranges, colour split heights, floor pitches and wall/glass colours (column profiles, region quantiles)'],
    'width': W, 'height': H, 'fps': 30, 'loop': 1, 'seed': 7,
    'background': '#3a3438',
    'systems': {
        'facade': {'type': 'shape', 'gamma': 'srgb', 'shapes': shapes},
    },
    'post': [
        ['blur', {'radius': 0.25}],
        ['grade', {'contrast': 1.0, 'saturation': 1.2, 'lift': 0.01}],
        ['silver', {'amount': 0.06, 'size': 1.0, 'crystals': 8, 'mono': 1}],
        ['lens', {'vignette': 0.25, 'chroma': 0.0008}],
    ],
    'display': {'flat': True},
}
with open(f'{here}/piece.json', 'w') as f:
    json.dump(doc, f, indent=1)
print('shapes', len(shapes), 'entries')
