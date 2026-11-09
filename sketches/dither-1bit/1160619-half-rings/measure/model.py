"""A CPU model of the drawing, fitted to the gif's frames pixel by pixel (no GPU needed).

Each ring k: the annulus |p - c| in [r_k - w/2, r_k + w/2] cut by the half plane (p - c) . n_k > s, n_k the ring's
'up' turned by its angle -360 (k + 1) (1 - cos(pi f / 150)) / 2 (degrees, clockwise on screen); s = half the seam.
Pixel (i, j) covers [i, i + 1] x [j, j + 1] (the engine's convention); coverage by S x S samples; the pen is laid on in
display space (v = 1 - coverage) and snapped to the gif's palette. Coordinate descent on (cx, cy, dr, w, s) against
frames 0, 37, 75, 113 by the share of pixels that differ by more than 64.

python sketches/dither-1bit/1160619-half-rings/measure/model.py
"""
import math
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
RADII = [7.7, 23.0, 38.02, 53.3, 68.34, 83.63, 98.69, 113.95, 128.97, 144.2, 159.21, 174.53, 189.53, 204.87, 219.89, 235.06]
PAL = np.array([0, 1, 15, 29, 43, 53, 60, 66, 72, 74, 77, 78, 79, 81, 86, 255], np.float32)
S = 4
FRAMES = [0, 37, 75, 113]
REF = {f: np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % f)), np.float32) for f in FRAMES}

ii, jj = np.meshgrid(np.arange(500, dtype=np.float32), np.arange(500, dtype=np.float32))
sub = (np.arange(S, dtype=np.float32) + 0.5) / S
SX = np.broadcast_to(ii[..., None, None] + sub[None, None, None, :], (500, 500, S, S)).reshape(500, 500, S * S)
SY = np.broadcast_to(jj[..., None, None] + sub[None, None, :, None], (500, 500, S, S)).reshape(500, 500, S * S)


def ease(f):
    return (1 - math.cos(math.pi * f / 150)) / 2


RADIAL = os.environ.get('RADIAL') == '1'   # radial butt ends trimmed by s px of arc at the mid radius (a strokes trim)


def render(f, cx, cy, dr, w, s):
    x = SX - cx
    y = SY - cy
    d = np.sqrt(x * x + y * y)
    cov = np.zeros((500, 500, S * S), bool)
    e = ease(f)
    for k, r in enumerate(RADII):
        r = r + dr
        band = np.abs(d - r) < w / 2
        a = math.radians(-360.0 * (k + 1) * e)
        # 'up' (0, -1) turned clockwise on screen by a: (sin a, -cos a)
        nx, ny = math.sin(a), -math.cos(a)
        if RADIAL:
            # angle from the ring's 'up' direction, |phi| < 90 deg - s / r (in degrees) is inside
            phi = np.arctan2(x * ny - y * nx, x * nx + y * ny)
            cov |= band & (np.abs(phi) < (math.pi / 2 - s / r))
        else:
            cov |= band & ((x * nx + y * ny) > s)
    c = cov.mean(axis=2)
    v = (1 - c) * 255
    q = PAL[np.abs(v[..., None] - PAL[None, None, :]).argmin(axis=2)]
    return q


def score(p):
    tot = 0
    for f in FRAMES:
        tot += (np.abs(render(f, *p) - REF[f]) > 64).mean()
    return tot / len(FRAMES)


def per_ring():
    """after the global fit: each ring's radius alone, +-0.25 / 0.125 / 0.0625 px"""
    global RADII
    p = [250.5, 250.5, -0.188, 13.96, 0.531]
    best = score(p)
    print('start', round(best, 5))
    for st in (0.25, 0.125, 0.0625):
        for k in range(len(RADII)):
            for dv in (-1, 1):
                old = RADII[k]
                RADII[k] = old + dv * st
                sc = score(p)
                if sc < best - 1e-6:
                    best = sc
                else:
                    RADII[k] = old
        print('step', st, round(best, 5))
    print('radii (dr applied):', [round(r + p[2], 3) for r in RADII])
    for f in FRAMES:
        r = render(f, *p)
        print('frame %3d: pixels off by > 64: %d' % (f, int((np.abs(r - REF[f]) > 64).sum())))


def main():
    if os.environ.get('PER_RING') == '1':
        return per_ring()
    p = [250.0, 250.0, 0.0, 13.96, 0.0]
    names = ['cx', 'cy', 'dr', 'w', 's']
    steps = [0.25, 0.25, 0.25, 0.25, 0.25]
    best = score(p)
    print('start', p, round(best, 5))
    for rnd in range(4):
        for k in range(len(p)):
            for dv in (-2, -1, 1, 2):
                q = list(p)
                q[k] = p[k] + dv * steps[k]
                sc = score(q)
                if sc < best - 1e-6:
                    best, p = sc, q
        print('round', rnd, [round(v, 3) for v in p], round(best, 5))
        steps = [v / 2 for v in steps]
    for f in FRAMES:
        r = render(f, *p)
        print('frame %3d: pixels off by > 64: %d' % (f, int((np.abs(r - REF[f]) > 64).sum())))
    print('best', dict(zip(names, [round(v, 3) for v in p])))


if __name__ == '__main__':
    main()
