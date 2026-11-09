"""The joint circle fit of geometry.py run on the reference (gif frames 0 and 75) and on our renders (frame_000 and
frame_075), side by side: centre, every band edge, and ours minus the reference. Also the cut row at frame 0.

python sketches/dither-1bit/1160619-half-rings/measure/fitboth.py
"""
import math
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REN = os.path.join(HERE, '..', 'renders')


def bilinear(img, x, y):
    h, w = img.shape
    x = np.clip(x, 0, w - 1.001)
    y = np.clip(y, 0, h - 1.001)
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = x - x0
    fy = y - y0
    a = img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx
    b = img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


def crossings(img, c, ang, rmax, step=0.02):
    rr = np.arange(0.5, rmax, step)
    v = bilinear(img, c[0] + rr * math.cos(ang), c[1] + rr * math.sin(ang))
    out = []
    for i in range(len(v) - 1):
        a, b = v[i], v[i + 1]
        if (a - 0.5) * (b - 0.5) < 0:
            t = (a - 0.5) / (a - b)
            out.append(rr[i] + t * step)
    return out


def fit(img0, img75, angles_top, angles_bottom):
    c0 = (250.0, 250.3)
    pts = []
    for a in angles_top:
        ang = math.radians(a)
        cr = crossings(img0, c0, ang, 247)
        if len(cr) == 32:
            for j, r in enumerate(cr):
                pts.append((c0[0] + r * math.cos(ang), c0[1] + r * math.sin(ang), j))
    rad0 = {}
    for x, y, j in pts:
        rad0.setdefault(j, []).append(math.hypot(x - c0[0], y - c0[1]))
    rad0 = {j: float(np.mean(v)) for j, v in rad0.items()}
    for a in list(angles_top) + list(angles_bottom):
        ang = math.radians(a)
        for r in crossings(img75, c0, ang, 247):
            jj = min(rad0, key=lambda q: abs(rad0[q] - r))
            if abs(rad0[jj] - r) < 0.6:
                pts.append((c0[0] + r * math.cos(ang), c0[1] + r * math.sin(ang), jj))
    J = sorted(rad0)
    idx = {j: k for k, j in enumerate(J)}
    A = np.zeros((len(pts), 2 + len(J)))
    b = np.zeros(len(pts))
    for row, (x, y, j) in enumerate(pts):
        A[row, 0], A[row, 1], A[row, 2 + idx[j]] = 2 * x, 2 * y, 1
        b[row] = x * x + y * y
    sol = np.linalg.lstsq(A, b, rcond=None)[0]
    cx, cy = sol[0], sol[1]
    edges = [math.sqrt(sol[2 + idx[j]] + cx * cx + cy * cy) for j in J]
    return cx, cy, edges


def load(p):
    return np.asarray(Image.open(p).convert('L'), dtype=np.float64) / 255.0


def main():
    top = range(186, 355, 2)
    bottom = range(6, 175, 2)
    R = fit(load(os.path.join(HERE, 'gif', '000.png')), load(os.path.join(HERE, 'gif', '075.png')), top, bottom)
    O = fit(load(os.path.join(REN, 'frame_000.png')), load(os.path.join(REN, 'frame_075.png')), top, bottom)
    print('centre  ref (%.3f, %.3f)   ours (%.3f, %.3f)' % (R[0], R[1], O[0], O[1]))
    print('edge   ref      ours     ours-ref')
    for j, (a, b) in enumerate(zip(R[2], O[2])):
        print('%2d %s %8.3f %8.3f  %+6.3f' % (j, 'in ' if j % 2 == 0 else 'out', a, b, b - a))
    d = np.array(O[2]) - np.array(R[2])
    print('mean ours-ref: inner %+.3f  outer %+.3f' % (d[0::2].mean(), d[1::2].mean()))
    # top-only and bottom-only centre estimates on the reference: fit cy with frame 75 halves separately
    for name, a0, a75 in [('ref', load(os.path.join(HERE, 'gif', '000.png')), load(os.path.join(HERE, 'gif', '075.png'))),
                          ('ours', load(os.path.join(REN, 'frame_000.png')), load(os.path.join(REN, 'frame_075.png')))]:
        # vertical extents along x = 250 at frame 75: up hits odd rings, down hits even rings
        col = a75[:, 250]
        e = []
        for y in range(len(col) - 1):
            p, q = col[y], col[y + 1]
            if (p - 0.5) * (q - 0.5) < 0:
                e.append(y + 0.5 + (p - 0.5) / (p - q))
        print(name, 'frame 75 column 250 edges:', ' '.join('%.2f' % v for v in e))


if __name__ == '__main__':
    main()
