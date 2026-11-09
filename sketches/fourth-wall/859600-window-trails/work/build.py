# Writes ../piece.json: the trails shader with the measured path (window centre on a superellipse about (205, 112), radii
# 76 x 83, from the ring's inner edge plus the window's half extent), the window's measured parts, the drag over the clip
# (centre angle 46.8 deg at frame 0 to 118.5 deg at frame 66, tracked by its black pane: work/pane.py) and the background.
# Run from the repo root:  python sketches/fourth-wall/859600-window-trails/work/build.py
import json
import math

here = 'sketches/fourth-wall/859600-window-trails'
N = 68
a0, a1 = math.radians(42.7), math.radians(118.3)   # on the refitted path: centre (260.5, 53) at frame 0, (166.5, 41) at 66
rate = (a1 - a0) / (66 / N)
params = {
    'phi': {'driver': 'keys', 'interp': 'linear', 'keys': [[0, round(a0, 4)], [1, round(a0 + rate, 4)]]},
    'pc': [202, 107], 'rx': 77.5, 'ry': 74.0, 'pathN': 2.5,   # the ring spans x 105-300, y 10-205 minus the window
    'K': 140.0, 'pace': 0.35, 'paceAt': round(math.radians(270), 4),   # copies ~2.3 px apart on top, ~4.7 px at the bottom
    'win': [40, 47], 'pane': [3, 11, 37, 44], 'marks': [9, 11],
    'dark': 0.15, 'mid': 0.43, 'frameL': 0.70, 'markL': 0.45, 'paneL': 0.08, 'paneRim': 0.02,
    'paper': 0.9, 'vig': 0.12, 'codeX': 118.0, 'code': [6, 7, 200], 'ink': 0.35,
    'small': [31, 29, 76, 86], 'smallL': 0.86,
    'band': 199.0, 'bandL': 0.1,
}
doc = {
    'name': '859600-window-trails',
    'ref': 'arena-859600',
    'label': 'a desktop that never repaints, as one shader: K copies of a window at fixed places round a measured path, each pixel the most recent copy covering it (the live window, then back one lap), so the drag direction turns a flat box into a twisted ribbon',
    'note': 'fourth wall / signal & glitch / process: a window dragged anticlockwise round a closed path on a frozen desktop: each refresh left a copy, so the path holds a lap of copies at fixed places (3 px apart) and the newest always lies on top; which edge of the older copies stays visible turns with the drag (right edges along the top, title bars down the left, left edges along the bottom, bottom edges up the right), so the flat box stacks into a twisted ribbon; the lap before is already there at frame 0. The clip shows the window dragged a fifth of a lap and jumps back, as the gif does. Filmed off a screen: grey, a blur, light grain. Refuses colour.',
    'source': ['reference: the window centre path (ring inner edge + half the window), the drag over the clip (black pane tracked per frame), the window parts and grey levels, the small window and the desk band; the editor\'s code is stand-in dashes (unreadable 4 px text)'],
    'width': 400, 'height': 225, 'fps': 16.667, 'loop': N, 'seed': 7,
    'background': [0, 0, 0],
    'systems': {
        'screen': {'type': 'shader', 'fs': 'file:trails.wgsl', 'params': params},
    },
    'post': [
        ['blur', {'radius': 0.35}],
        ['silver', {'amount': 0.15, 'size': 1.0, 'crystals': 8, 'mono': 1}],
    ],
    'display': {'flat': True},
}
json.dump(doc, open(f'{here}/piece.json', 'w'), indent=1)
print('wrote piece.json')
