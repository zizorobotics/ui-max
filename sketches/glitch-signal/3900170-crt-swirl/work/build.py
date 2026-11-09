# Writes ../piece.json: the swirl shader with the measured cycle (U.cyc = t - lag, the lag measured every 3 frames by
# work/stable.py: the circular mean of hue_f - hue_0 + f/N) as a keys driver, the ridge tilt over the loop, and the tube.
# Run from the repo root:  python sketches/glitch-signal/3900170-crt-swirl/work/build.py
import json

here = 'sketches/glitch-signal/3900170-crt-swirl'
N = 39
lag = {0: 0.00, 3: 0.03, 6: 0.07, 9: 0.11, 12: 0.12, 15: 0.10, 18: 0.12, 21: 0.10, 24: 0.03, 27: 0.01, 30: 0.01, 33: 0.00, 36: 0.01, 39: 0.0}
cyc = [[f / N, round(f / N - l, 4)] for f, l in sorted(lag.items())]
params = {
    'loopN': N,
    'cyc': {'driver': 'keys', 'keys': cyc, 'interp': 'linear'},
    'satK': 1.35, 'gain': 1.6, 'wash': 0.35,
    'c': [245, 185],
    # the four field keys (frames 0, 10, 21, 30): the cycle at each, and hat weights over the loop (linear keys, sum 1)
    'cycK': [0.0, round(10 / N - 0.113, 4), round(21 / N - lag[21], 4), round(30 / N - lag[30], 4)],
    'wK': {'driver': 'keys', 'interp': 'linear', 'keys': [[0, [1, 0, 0, 0]], [10 / N, [0, 1, 0, 0]], [21 / N, [0, 0, 1, 0]],
                                                          [30 / N, [0, 0, 0, 1]], [1, [1, 0, 0, 0]]]},
    'turn': -0.4,   # a fixed tilt: the reference's ridges do not spin (compare: -0.06 deg a frame)
    'swirl': 1.4, 'swirlR': 110.0,
    'period': 7.5, 'warpA': 6.0, 'warpF': 0.012, 'drift': 0.8,
    'segL': 12.0, 'segA': 0.6, 'segJ': 2.5, 'segF': 0.04,
    'sharp': 2.0, 'lo': 0.55,
    'tlo': [2, 1], 'thi': [498, 367], 'radii': [18, 18, 50, 40], 'edge': 1.5,
}
doc = {
    'name': '3900170-crt-swirl',
    'ref': 'arena-3900170',
    'label': 'a hue cycle on a measured field: four coarse keys of the swirl (hue as a saturation-scaled vector, value), each turned to now by the measured uneven cycle and blended by hat weights, under a ridge raster twisted about the centre, in a tube with its own corner radii',
    'note': 'signal & glitch / process: a video synthesizer swirl on a filmed CRT: a hue field that barely moves but cycles through the rainbow once a loop (measured: within 0.02-0.31 turns of frame 0, up to 0.12 turns ahead mid-loop), held as four coarse keys (frames 0, 10, 21, 30: hue as a vector scaled by saturation, and value), each key turned to now by the cycle since its frame and blended by hat weights, so hues never cross-fade through grey; its form carried by a fingerprint of ridges ~7 px apart, broken into elongated pieces, twisted about the swirl centre (more near it) and washing toward white on their crests; the set filmed with rounded corners, tighter at the top. Refuses flat colour and straight lines.',
    'source': ['reference: the colour field at frames 0, 10, 21 and 30, blurred (3 px) and coarse (4 px cells: hue, saturation, value), the hue cycle per frame, the tube outline; the ridges, their twist and the cycle between the keys are procedural'],
    'width': 500, 'height': 369, 'fps': 16.667, 'loop': N, 'seed': 7,
    'background': [0, 0, 0],
    'images': {'field': {'url': 'field.png', 'srgb': False}, 'field10': {'url': 'field10.png', 'srgb': False},
               'field21': {'url': 'field21.png', 'srgb': False}, 'field30': {'url': 'field30.png', 'srgb': False}},
    'systems': {
        'tube': {'type': 'shader', 'fs': 'file:swirl.wgsl', 'params': params,
                 'inputs': {'field': '@field', 'field10': '@field10', 'field21': '@field21', 'field30': '@field30'}},
    },
    'post': [
        ['blur', {'radius': 0.15}],
        ['bloom', {'threshold': 0.8, 'knee': 0.5, 'strength': 0.15, 'levels': 4}],
    ],
    'display': {'flat': True},
}
json.dump(doc, open(f'{here}/piece.json', 'w'), indent=1)
print('wrote piece.json')
