# Writes ../piece.json: the band edges measured off the gif every 3 frames (row profile over x 60-440, smoothed over 7
# rows, lit where the mean luma passes 0.3), tracked into five band slots (the band entering at the top, then the four
# below it), each slot's (top, bottom) a keys driver over the loop; a slot at t = 1 is where the next slot was at t = 0,
# so the loop closes. Values at the screen's edges are clamped measurements and are pushed off screen. Run from the
# repo root:  python sketches/glitch-signal/1513761-dash-fray/work/build.py
import json
import numpy as np
from PIL import Image

here = 'sketches/glitch-signal/1513761-dash-fray'
N, STEP = 90, 3
W = np.array([0.2126, 0.7152, 0.0722])


def intervals(f):
    a = np.asarray(Image.open(f'{here}/ref/f{f:02d}.png').convert('RGB')).astype(float) / 255.0
    prof = np.convolve((a @ W)[:, 60:440].mean(axis=1), np.ones(7) / 7, mode='same')
    lit = prof > 0.3
    iv, start = [], None
    for y, v in enumerate(lit):
        if v and start is None:
            start = y
        if not v and start is not None:
            if y - start > 3:
                iv.append([start, y - 1])
            start = None
    if start is not None:
        iv.append([start, len(lit) - 1])
    return iv


frames = list(range(0, N, STEP))
meas = {f: intervals(f) for f in frames}
# slots: 0 = the band that enters at the top during the loop, 1..4 = the bands present at frame 0, top to bottom
first = meas[0]
assert len(first) == 4, first
track = {1: {0: first[0]}, 2: {0: first[1]}, 3: {0: first[2]}, 4: {0: first[3]}, 0: {}}
for f in frames[1:]:
    iv = list(meas[f])
    prev = f - STEP
    used = set()
    for s in (4, 3, 2, 1, 0):
        if prev not in track[s]:
            continue
        pt, pb = track[s][prev]
        best = None
        for j, (t, b) in enumerate(iv):
            if j in used:
                continue
            d = abs((t + b) / 2 - (pt + pb) / 2)
            if d < 30 and (best is None or d < best[0]):
                best = (d, j)
        if best is not None:
            used.add(best[1])
            track[s][f] = iv[best[1]]
    for j, (t, b) in enumerate(iv):
        if j not in used and t < 60:
            track[0][f] = [t, b]
for s in range(5):
    print('slot', s, ' '.join(f'{f}:{v[0]}-{v[1]}' for f, v in sorted(track[s].items())))

TOP_CLAMP, BOT_CLAMP = 43, 452     # measured values at or past these are the screen's edges, not the band's
OFF_TOP, OFF_BOT = 30, 470


def edge(v):
    t, b = v
    return [OFF_TOP if t <= TOP_CLAMP else t, OFF_BOT if b >= BOT_CLAMP else b]


keys = {s: [] for s in range(5)}
for s in range(5):
    for f in frames:
        if f in track[s]:
            keys[s].append([f / N, edge(track[s][f])])
# slot 0 before it shows: coming down from above the screen to its first measured bottom
f0 = min(track[0])
b0 = track[0][f0][1]
pre = [[0.0, [-110, -100]], [0.62, [-70, -60]], [max(0.63, f0 / N - 0.05), [OFF_TOP, b0 - 6]]]
keys[0] = pre + keys[0]
# slot 4 after it leaves: below the screen
lastC = max(track[4])
keys[4].append([lastC / N + STEP / N, [OFF_BOT - 6, OFF_BOT + 10]])
keys[4].append([1.0, [OFF_BOT + 40, OFF_BOT + 90]])
# the loop closes: slot s at t = 1 is slot s + 1 at t = 0
for s in range(4):
    keys[s].append([1.0, keys[s + 1][0][1] if s + 1 != 1 else edge(first[0])])
keys[0][-1] = [1.0, edge(first[0])]
for s in range(1, 4):
    keys[s][-1] = [1.0, edge(first[s])]
for s in range(5):
    print('keys', s, json.dumps(keys[s]))

params = {
    'loopN': N,
    'scr': [31, 40, 467, 459],          # the screen's lit rectangle (x0, y0, x1, y1), measured off the time mean
    'row0': 3.70, 'py': 3.578,          # row centres y = row0 + k * py (fitted on 100 maxima, coherence 0.98; +0.5: pixel centres)
    'col0': 2.09, 'px': 5.436, 'drift': 1.359,   # dash centres x = col0 + drift * k + j * px (each row a quarter pitch on)
    'dw': 4.4, 'dh': 1.65, 'soft': 0.45,  # the dash: width and height in px, edge softness
    'on': 1.0, 'jit': 0.25, 'off': 0.006,  # a lit dash, its brightness jitter, an unlit cell's faint glow
    'ragA': 2.0, 'ragF': 0.05, 'lumpA': 5.0, 'lumpF': 0.008, 'lumpT': 0.6,  # edge raggedness: fine teeth, big lumps (px, 1/px)
    'botA': 4.0, 'botF': 0.02,
    'frayLen': 55.0, 'spread': 2.0, 'waveA': 8.0, 'waveF': 0.005, 'waveT': 0.8, 'fall': 50.0,
    'keep0': 0.55, 'keep1': 0.2, 'keepF': 0.015, 'loose': 0.85,
    'rim': 0.2, 'rimW': 6.0,             # the bright lip of a band's top rows
}
for s in range(5):
    params[f's{s}'] = {'driver': 'keys', 'keys': keys[s], 'interp': 'linear'}

doc = {
    'name': '1513761-dash-fray',
    'ref': 'arena-1513761',
    'label': 'a terminal of dash cells on a fixed diagonal lattice (5.436 x 3.578 px, each row a quarter pitch on) lit by bands whose edges are measured keys per band slot; below each band the rows come loose into spreading wavy threads',
    'note': 'signal & glitch / process: a text-mode screen whose cells never move: one dash per cell on a lattice measured off the gif (rows 3.578 px apart, dashes 5.436 px apart, every row a quarter pitch to the right of the last); bands of lit rows slide down over it, each band with its own pace and breathing thickness (its top and bottom are keys measured every 3 frames and tracked into five slots, so the loop closes by construction: a slot ends where the next began); the tops are ragged by a noise per column; below each band the rows come loose: they hang in spreading wavy threads that thin out and dim with depth; a grey render through bloom (the glow) and a gradient map of the cyan ramp. Refuses a second colour, shapes and gradients.',
    'source': ['reference: band top and bottom heights per band every 3 frames (row-profile measurement), the dash lattice pitch and phase, the screen rectangle'],
    'width': 500, 'height': 500, 'fps': 33.333, 'loop': N, 'seed': 7,
    'background': [0, 0, 0],
    'systems': {
        'screen': {'type': 'shader', 'fs': 'file:dash.wgsl', 'params': params},
    },
    'post': [
        ['blur', {'radius': 0.25}],
        ['bloom', {'threshold': 0.3, 'knee': 0.4, 'strength': 0.45, 'levels': 3}],
        ['gradientMap', {'gamma': 2.2, 'stops': [[0.0, '#010303'], [0.03, '#031010'], [0.08, '#0a2a2a'], [0.18, '#114746'],
                                                  [0.32, '#1d7575'], [0.5, '#45c2bf'], [0.75, '#6fe6e2'], [1.0, '#9af7f6']]}],
    ],
    'display': {'flat': True},
}
with open(f'{here}/piece.json', 'w') as fh:
    json.dump(doc, fh, indent=1)
print('wrote', f'{here}/piece.json')
