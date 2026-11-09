"""A numpy twin of the orb-run shader (print.fs in piece.json), fitted to the reference in OKLab.

The shader's noise is replaced by its mean (wobble 0, streak 0.5), so the fit places the dyes, their reach and their
colours; the GPU adds the texture back.

python measure/twin.py fit      -> measure/fit.json, measure/twin.png, the error by row band
python measure/twin.py write    -> the fitted params into piece.json's systems.print.params
From the template (recipes/chroma-field/orb-run/twin.py): add --piece <piece folder> --ref <reference image>; the brush
strokes (BRUSH below) are this reference's: measure yours with edge.py and brush.py first.
"""
import json
import sys
import numpy as np
from PIL import Image
from scipy.optimize import least_squares

ROOT = 'C:/Users/ASUS/Documents/Claude/UI-Design/'
HERE = ROOT + 'sketches/chroma-field/2122734-orb-run/'
REF = ROOT + 'collection/arena/procedural-aesthetics/2122734-photographic-paintings/original.jpg'
if '--piece' in sys.argv:
    HERE = sys.argv[sys.argv.index('--piece') + 1].rstrip('/') + '/'
if '--ref' in sys.argv:
    REF = sys.argv[sys.argv.index('--ref') + 1]
W, H = Image.open(REF).size
S = 2  # fit on a 2x grid

# name, initial, low, high (pairs a, b written as a and a width so the order holds)
SPEC = [
    ('cx', 186.5, 176, 197), ('cy', 130, 118, 142), ('r1', 73, 60, 85), ('r2', 60, 25, 120), ('h', 170, 90, 260),
    ('y0', 140, 90, 230), ('sK0', 0.8, 0.4, 0.9), ('sK1', 0.04, 0, 0.8), ('kIn', 0.25, 0, 1.5), ('kMax', 16, 0, 90),
    ('kF0', 255, 170, 420), ('kFw', 90, 5, 220),
    ('sB0', 1.5, 0.3, 30), ('sB1', 0.1, 0, 0.8), ('offB', 0.5, -3, 3), ('bHaze', 0.3, 0, 3), ('bHo', 12, -20, 60),
    ('bHs', 22, 2, 90), ('bF0', 330, 240, 440), ('bFw', 55, 5, 200),
    ('sM0', 3, 0.3, 90), ('sM1', 0.15, 0, 1), ('offM', 0.5, -3, 3), ('mG0', 280, 180, 420), ('mGw', 90, 5, 250),
    ('haze', 0.22, 0, 3), ('mHo', 70, 0, 160), ('mHs', 60, 5, 160), ('hY0', 200, 120, 380), ('hYw', 80, 5, 250),
    ('pool', 0.22, 0, 3), ('poolW', 110, 20, 1000), ('pY0', 290, 200, 420), ('pYw', 105, 5, 250),
    ('cAmt', 0.3, 0, 3), ('cOff', 8, -10, 40), ('sC0', 4, 0.5, 30), ('sC1', 0.05, 0, 0.6), ('cF0', 300, 200, 440),
    ('cFw', 60, 5, 200), ('eC0', 1.0, 0, 8), ('eC1', 0.6, 0, 8), ('eC2', 0.15, 0, 8),
    ('cSide', 0.0, -1, 1), ('endPool', 0.3, 0, 3), ('endPoolW', 4, 1, 20),
    ('eK0', 4.2, 0.5, 10), ('eK1', 5.6, 0.5, 10), ('eK2', 5.3, 0.5, 10),
    ('eB0', 3.6, 0, 10), ('eB1', 3.1, 0, 10), ('eB2', 1.0, 0, 10),
    ('eM0', 0.36, 0, 6), ('eM1', 0.88, 0, 6), ('eM2', 0.17, 0, 6),
    ('cr0', 0.871, 0.5, 1), ('cr1', 0.846, 0.5, 1), ('cr2', 0.807, 0.5, 1),
    ('bo0', 0.863, 0.5, 1), ('bo1', 0.863, 0.5, 1), ('bo2', 0.93, 0.5, 1),
]
NAMES = [s[0] for s in SPEC]
RECT = (27, 27, 349, 428)
B_AMT, M_AMT = 1.5, 2.3
# the brush, measured (edge.py: the emulsion's edge; brush.py and brushv.py: where the pink stops in each stroke).
# st: (x0, x1, edge y, 0); pk: (x0, x1, pink end y, the share of pink left below the end)
BRUSH = {'edgeOut': 411, 'st0': [20, 87, 411, 0], 'st1': [87, 113, 423, 0], 'st2': [113, 219, 437, 0],
         'st3': [219, 360, 416, 0], 'st4': [360, 360, 416, 0], 'teeth': 6, 'teethF': 0.45, 'edgeSoft': 1.2,
         'pinkOut': 999, 'pk0': [88, 109, 398, 0], 'pk1': [109, 125, 416, 0], 'pk2': [125, 143, 430, 0],
         'pk3': [143, 202, 402, 0.55], 'pk4': [202, 250, 411, 0], 'pk5': [250, 289, 413, 0], 'pk6': [289, 360, 395, 0],
         'pinkSoft': 2.5, 'pinkTeeth': 5, 'bristle': 0.1, 'bristleF': [0.35, 0.015], 'bristleL': [20, 3], 'fibre': 0.015,
         'grain': 0.02}


def span(x, a, b):
    return sstep(a - 1.5, a + 1.5, x) * (1 - sstep(b - 1.5, b + 1.5, x))


def strokes(X, out, keys, slot):
    e = np.full_like(X, float(out))
    for k in keys:
        s = BRUSH[k]
        e = e + (s[slot] - e) * span(X, s[0], s[1])
    return e


def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def cov(d, s):
    return 1 - sstep(-s, s, d)


def ucap(px, py, r1, r2, h):
    px = np.abs(px)
    b = (r1 - r2) / h
    a = np.sqrt(max(1 - b * b, 1e-6))
    k = -b * px + a * py
    d_top = np.sqrt(px * px + py * py) - r1
    d_bot = np.sqrt(px * px + (py - h) ** 2) - r2
    d_mid = a * px + b * py - r1
    return np.where(k < 0, d_top, np.where(k > a * h, d_bot, d_mid))


def render(p, step=S):
    q = dict(zip(NAMES, p))
    xs = (np.arange(0, W, step) + 0.5 * step)
    ys = (np.arange(0, H, step) + 0.5 * step)
    X, Y = np.meshgrid(xs, ys)
    g = np.maximum(Y - q['y0'], 0)
    gB = sstep(q['y0'] - 20, q['y0'] + 60, Y)
    d = ucap(X - q['cx'], Y - q['cy'], q['r1'], q['r2'], q['h'])
    sK = q['sK0'] + q['sK1'] * g
    sB = q['sB0'] + q['sB1'] * g
    sM = q['sM0'] + q['sM1'] * g
    K = cov(d + np.minimum(q['kIn'] * g, q['kMax']), sK) * (1 - sstep(q['kF0'], q['kF0'] + q['kFw'], Y))
    hide = 1 - 0.9 * K
    B = gB * hide * (B_AMT * cov(d - q['offB'] * sB, sB) + q['bHaze'] * cov(d - q['bHo'], q['bHs'])) \
        * (1 - sstep(q['bF0'], q['bF0'] + q['bFw'], Y))
    streak = 0.5
    rx0, ry0, rx1, ry1 = RECT
    band = sstep(rx0, rx0 + 30, X) * (1 - sstep(rx1 - 30, rx1, X))
    pool = q['pool'] * sstep(q['pY0'], q['pY0'] + q['pYw'], Y) * band \
        * (0.35 + 0.65 * np.exp(-np.abs(X - q['cx']) / q['poolW'])) * (0.55 + 0.45 * streak)
    M = (M_AMT * sstep(q['mG0'], q['mG0'] + q['mGw'], Y) * cov(d - q['offM'] * sM, sM)
         + q['haze'] * sstep(q['hY0'], q['hY0'] + q['hYw'], Y) * cov(d - q['mHo'], q['mHs']) + pool) * hide
    pk = ['pk%d' % i for i in range(7)]
    pe = strokes(X, BRUSH['pinkOut'], pk, 2)
    tail = strokes(X, 0.0, pk, 3)
    above = 1 - sstep(pe - BRUSH['pinkSoft'], pe + BRUSH['pinkSoft'], Y)
    M = M * (above * (1 + q['endPool'] * np.exp(-np.maximum(pe - Y, 0) / q['endPoolW'])) + (1 - above) * tail)
    sC = q['sC0'] + q['sC1'] * g
    side = 1 - q['cSide'] * np.tanh((X - q['cx']) / 8)
    C = gB * q['cAmt'] * side * cov(d - q['cOff'], sC) * (1 - sstep(q['cF0'], q['cF0'] + q['cFw'], Y))
    edgeY = strokes(X, BRUSH['edgeOut'], ['st%d' % i for i in range(5)], 2)
    inside = (X >= rx0) * (X <= rx1) * (Y >= ry0) * (1 - sstep(edgeY - BRUSH['edgeSoft'], edgeY + BRUSH['edgeSoft'], Y))
    cream = np.array([q['cr0'], q['cr1'], q['cr2']])
    border = np.array([q['bo0'], q['bo1'], q['bo2']])
    eK = np.array([q['eK0'], q['eK1'], q['eK2']])
    eB = np.array([q['eB0'], q['eB1'], q['eB2']])
    eM = np.array([q['eM0'], q['eM1'], q['eM2']])
    eC = np.array([q['eC0'], q['eC1'], q['eC2']])
    paper = border + (cream - border) * inside[..., None]
    od = (K[..., None] * eK + B[..., None] * eB + M[..., None] * eM + C[..., None] * eC) * inside[..., None]
    return np.maximum(paper * np.exp(-od), 0)


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def oklab(lin):
    M1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566],
                   [0.0883024619, 0.2817188376, 0.6299787005]])
    M2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099],
                   [0.0259040371, 0.7827717662, -0.8086757660]])
    lms = np.cbrt(np.maximum(lin @ M1.T, 0))
    return lms @ M2.T


ref8 = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64) / 255
ref_lin = srgb_to_lin(ref8)
Hc, Wc = (H // S) * S, (W // S) * S
ref_lin_s = ref_lin[:Hc, :Wc].reshape(Hc // S, S, Wc // S, S, 3).mean((1, 3))
ref_lab = oklab(ref_lin_s)


def resid(v):
    im = render(v)[:Hc // S, :Wc // S]
    return (oklab(im) - ref_lab).ravel()


def bands(v, label):
    im = render(v)[:Hc // S, :Wc // S]
    de = np.sqrt(((oklab(im) - ref_lab) ** 2).sum(-1))
    rows = de.shape[0]
    out = []
    for i in range(8):
        out.append('%.3f' % de[i * rows // 8:(i + 1) * rows // 8].mean())
    print('%-6s mean dE %.4f  by eighth: %s' % (label, de.mean(), ' '.join(out)))


def to_params(v):
    q = dict(zip(NAMES, [float(x) for x in v]))
    r = lambda x: round(x, 4)
    return {
        'c': [r(q['cx']), r(q['cy'])], 'r1': r(q['r1']), 'r2': r(q['r2']), 'h': r(q['h']), 'y0': r(q['y0']),
        'sK': [r(q['sK0']), r(q['sK1'])], 'kIn': r(q['kIn']), 'kMax': r(q['kMax']),
        'kFade': [r(q['kF0']), r(q['kF0'] + q['kFw'])],
        'sB': [r(q['sB0']), r(q['sB1'])], 'offB': r(q['offB']), 'bAmt': B_AMT, 'bHaze': r(q['bHaze']),
        'bHazeD': [r(q['bHo']), r(q['bHs'])], 'bFade': [r(q['bF0']), r(q['bF0'] + q['bFw'])],
        'sM': [r(q['sM0']), r(q['sM1'])], 'offM': r(q['offM']), 'mAmt': M_AMT,
        'mGate': [r(q['mG0']), r(q['mG0'] + q['mGw'])], 'haze': r(q['haze']), 'mHazeD': [r(q['mHo']), r(q['mHs'])],
        'hazeY': [r(q['hY0']), r(q['hY0'] + q['hYw'])], 'pool': r(q['pool']), 'poolW': r(q['poolW']),
        'poolY': [r(q['pY0']), r(q['pY0'] + q['pYw'])],
        'epsK': [r(q['eK0']), r(q['eK1']), r(q['eK2'])], 'epsB': [r(q['eB0']), r(q['eB1']), r(q['eB2'])],
        'epsM': [r(q['eM0']), r(q['eM1']), r(q['eM2'])],
        'cAmt': r(q['cAmt']), 'cOff': r(q['cOff']), 'sC': [r(q['sC0']), r(q['sC1'])],
        'cFade': [r(q['cF0']), r(q['cF0'] + q['cFw'])], 'epsC': [r(q['eC0']), r(q['eC1']), r(q['eC2'])],
        'cSide': r(q['cSide']), 'endPool': r(q['endPool']), 'endPoolW': r(q['endPoolW']),
        'cream': [r(q['cr0']), r(q['cr1']), r(q['cr2'])], 'border': [r(q['bo0']), r(q['bo1']), r(q['bo2'])],
    }


if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'fit'
    v0 = np.array([s[1] for s in SPEC], dtype=np.float64)
    lo = np.array([s[2] for s in SPEC], dtype=np.float64)
    hi = np.array([s[3] for s in SPEC], dtype=np.float64)
    if mode == 'fit':
        try:  # start from the last fit where a param existed
            last = json.load(open(HERE + 'measure/fit.json'))
            old = [n for n in NAMES if not (n.startswith('eC') or n in ('cAmt', 'cOff', 'sC0', 'sC1', 'cF0', 'cFw'))]
            names = last.get('names', old)
            for i, x in enumerate(last.get('x', [])[:len(names)]):
                nm = names[i]
                if nm in NAMES and nm != 'sK0':
                    v0[NAMES.index(nm)] = x
        except FileNotFoundError:
            pass
        bands(v0, 'start')
        sol = least_squares(resid, np.clip(v0, lo + 1e-6, hi - 1e-6), bounds=(lo, hi), x_scale='jac',
                            loss='soft_l1', f_scale=0.05, max_nfev=400)
        bands(sol.x, 'fit')
        json.dump({'names': NAMES, 'x': sol.x.tolist(), 'params': to_params(sol.x)},
                  open(HERE + 'measure/fit.json', 'w'), indent=1)
        im = lin_to_srgb(render(sol.x, 1))
        Image.fromarray((im * 255 + 0.5).astype(np.uint8)).save(HERE + 'measure/twin.png')
        for k, v in to_params(sol.x).items():
            print(' ', k, v)
    elif mode == 'write':
        fit = json.load(open(HERE + 'measure/fit.json'))
        piece = json.load(open(HERE + 'piece.json', encoding='utf-8'))
        piece['systems']['print']['params'].update(fit['params'])
        piece['systems']['print']['fs'] = 'file:print.wgsl'
        # the brush (measured): the emulsion's stroke ends, the pink's stroke ends, teeth and bristle streaks
        for k, v in BRUSH.items():
            piece['systems']['print']['params'][k] = v
        piece['systems']['print']['params'].pop('bristleY', None)
        json.dump(piece, open(HERE + 'piece.json', 'w', encoding='utf-8', newline='\n'), indent=1, ensure_ascii=False)
        print('wrote', len(fit['params']), 'params')
