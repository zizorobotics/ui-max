"""Centre, band edges and pen width of arena-1160619 by one joint circle fit over many angles.

Every 0.5 crossing on radial profiles (frames 0 and 75, where all halves lie on the horizontal diameter) is a point on
one of the band edges; x^2 + y^2 = 2 cx x + 2 cy y + c_j is linear in (cx, cy, c_j), so one least squares gives the
centre and every edge radius. The model: the gif's 16 bands are strokes of one pen on radii r_k = r0 + step * k.

python sketches/dither-1bit/1160619-half-rings/measure/geometry.py
"""
import math
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def load(k):
    return np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k)), dtype=np.float64) / 255.0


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


def main():
    c0 = (250.0, 250.4)
    pts = []  # (x, y, edge index)
    for frame, angs in [(0, range(186, 355, 2)), (75, list(range(186, 355, 2)) + list(range(6, 175, 2)))]:
        img = load(frame)
        for a in angs:
            ang = math.radians(a)
            cr = crossings(img, c0, ang, 247)
            if frame == 0:
                if len(cr) != 32:
                    continue
                for j, r in enumerate(cr):
                    pts.append((c0[0] + r * math.cos(ang), c0[1] + r * math.sin(ang), j))
            else:
                # frame 75: every other band missing per half; keep crossings matched to frame-0 radii by nearest edge
                pts_f = [(c0[0] + r * math.cos(ang), c0[1] + r * math.sin(ang), r) for r in cr]
                for x, y, r in pts_f:
                    pts.append((x, y, -1 - int(round(r * 10))))  # resolved below
    # resolve frame-75 edges to edge indices using frame-0 radii (approximate)
    P0 = [p for p in pts if p[2] >= 0]
    radii0 = {}
    for x, y, j in P0:
        radii0.setdefault(j, []).append(math.hypot(x - c0[0], y - c0[1]))
    rad0 = {j: float(np.mean(v)) for j, v in radii0.items()}
    resolved = []
    for x, y, j in pts:
        if j >= 0:
            resolved.append((x, y, j))
        else:
            r = math.hypot(x - c0[0], y - c0[1])
            jj = min(rad0, key=lambda q: abs(rad0[q] - r))
            if abs(rad0[jj] - r) < 0.6:
                resolved.append((x, y, jj))
    J = sorted(rad0)
    idx = {j: k for k, j in enumerate(J)}
    A = np.zeros((len(resolved), 2 + len(J)))
    b = np.zeros(len(resolved))
    for row, (x, y, j) in enumerate(resolved):
        A[row, 0] = 2 * x
        A[row, 1] = 2 * y
        A[row, 2 + idx[j]] = 1
        b[row] = x * x + y * y
    sol = np.linalg.lstsq(A, b, rcond=None)[0]
    cx, cy = sol[0], sol[1]
    edges = [math.sqrt(sol[2 + idx[j]] + cx * cx + cy * cy) for j in J]
    res = A @ sol - b
    print('points', len(resolved), 'centre (%.3f, %.3f)' % (cx, cy))
    inner = edges[0::2]
    outer = edges[1::2]
    mids = [(a + c) / 2 for a, c in zip(inner, outer)]
    widths = [c - a for a, c in zip(inner, outer)]
    for k in range(len(mids)):
        print('  band %2d  inner %7.3f  outer %7.3f  mid %7.3f  width %6.3f' % (k, inner[k], outer[k], mids[k], widths[k]))
    k = np.arange(len(mids))
    s, r0 = np.polyfit(k, mids, 1)
    print('mid = %.3f + %.4f k   (resid max %.3f)' % (r0, s, np.abs(np.array(mids) - (r0 + s * k)).max()))
    print('width mean %.3f  (min %.3f max %.3f); gap mean %.3f' % (np.mean(widths), min(widths), max(widths), np.mean([inner[i + 1] - outer[i] for i in range(len(mids) - 1)])))
    print('radii list:', [round(m, 2) for m in mids])
    # the cut: frame 0, column profiles near the left and right ends: where does the dark end vertically?
    f0 = load(0)
    for x in [20, 60, 120, 380, 440, 480]:
        col = f0[244:256, x]
        print('frame 0 column x=%d rows 244..255:' % x, ' '.join('%.2f' % v for v in col))


if __name__ == '__main__':
    main()
