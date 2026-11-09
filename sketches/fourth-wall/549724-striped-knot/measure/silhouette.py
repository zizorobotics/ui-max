"""The knot's silhouette per frame in arena-549724: a vertical box blur over one line spacing turns the line field into
flat grey, the black tube stays dark; moments of the dark mask (area, centroid, orientation, the 3-fold angle of the
outline) say how the knot turns. Also the background lines' spacing and phase from the left margin.

python sketches/fourth-wall/549724-striped-knot/measure/silhouette.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def load(k):
    return np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64) / 255.0


def main():
    # background lines: the left margin's column profile (x 0..30), line centres by local maxima
    a = load(0)
    prof = a[:, 2:30].mean(axis=1)
    cents = []
    for y in range(1, 499):
        if prof[y] > prof[y - 1] and prof[y] >= prof[y + 1] and prof[y] > 0.2:
            y0, y1, y2 = prof[y - 1], prof[y], prof[y + 1]
            den = y0 - 2 * y1 + y2
            cents.append(round(y + 0.5 + (0.5 * (y0 - y2) / den if den else 0), 2))
    gaps = np.diff(cents)
    print('background lines', len(cents), 'first', cents[:3], 'last', cents[-2:], 'spacing mean', round(float(gaps.mean()), 3), 'p5/p95', [round(float(np.percentile(gaps, q)), 2) for q in (5, 95)])
    print('line peak value (margin mean)', round(float(prof[[int(c) for c in cents]].mean()), 3))
    yy, xx = np.mgrid[0:500, 0:500]
    rows = []
    for k in range(20):
        f = load(k)
        k11 = np.ones(11) / 11
        b = np.apply_along_axis(lambda c: np.convolve(c, k11, mode='same'), 0, f)
        b = np.apply_along_axis(lambda r: np.convolve(r, np.ones(5) / 5, mode='same'), 1, b)
        m = b < 0.045
        m[:15] = False
        m[-15:] = False
        A = m.sum()
        cx, cy = xx[m].mean(), yy[m].mean()
        dx, dy = xx[m] - cx, yy[m] - cy
        mu20, mu02, mu11 = (dx * dx).mean(), (dy * dy).mean(), (dx * dy).mean()
        ang = 0.5 * np.degrees(np.arctan2(2 * mu11, mu20 - mu02))
        # 3-fold angle of the mask about its centroid: arg of sum r^2 e^{3 i theta}
        th = np.arctan2(dy, dx)
        z3 = (np.hypot(dx, dy) ** 2 * np.exp(3j * th)).sum()
        rows.append((k, int(A), round(float(cx), 1), round(float(cy), 1), round(float(ang), 1), round(float(np.degrees(np.angle(z3)) / 3), 2), round(float(np.abs(z3) / (A * (mu20 + mu02))), 3)))
        if k == 0:
            Image.fromarray((m * 255).astype(np.uint8)).save(os.path.join(HERE, 'mask_000.png'))
    print('frame, area, cx, cy, orientation (deg), 3-fold angle (deg), 3-fold strength')
    for r in rows:
        print(r)


if __name__ == '__main__':
    main()
