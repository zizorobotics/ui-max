"""The fan's angular darkness profile at several radii, reference against render (paper-ink-2).

python fanprofile.py <ref> <render> <out.png>
For each radius r the arc about the origin is sampled every 0.25 px of arc length (bilinear) and its darkness
(paper - grey) drawn as a strip: reference above, render below, angles -40..105 degrees left to right. Prints, per radius
and per 5-degree bin, the summed darkness of each (ref / ours) so a bin where ours is light or heavy shows at once.
"""
import sys
import numpy as np
from PIL import Image

O = (108.0, 177.75)
RADII = [40, 70, 100, 140, 180, 230, 280]
A0, A1 = -40.0, 105.0


def grey(path):
    return np.asarray(Image.open(path).convert('L')).astype(np.float64)


def sample(g, xs, ys):
    h, w = g.shape
    xs = np.clip(xs, 0, w - 1.001)
    ys = np.clip(ys, 0, h - 1.001)
    x0 = np.floor(xs).astype(int)
    y0 = np.floor(ys).astype(int)
    fx = xs - x0
    fy = ys - y0
    return (g[y0, x0] * (1 - fx) * (1 - fy) + g[y0, x0 + 1] * fx * (1 - fy) + g[y0 + 1, x0] * (1 - fx) * fy
            + g[y0 + 1, x0 + 1] * fx * fy)


def profile(g, r):
    n = int(np.radians(A1 - A0) * r / 0.25)
    th = np.radians(np.linspace(A0, A1, n))
    v = sample(g, O[0] + r * np.cos(th), O[1] + r * np.sin(th))
    paper = np.percentile(v, 90)
    return np.degrees(th), np.clip(paper - v, 0, None)


ref, ours, out = grey(sys.argv[1]), grey(sys.argv[2]), sys.argv[3]
W = 1450
rows = []
for r in RADII:
    thr, dr = profile(ref, r)
    tho, do = profile(ours, r)
    xs = np.linspace(A0, A1, W)
    a = np.interp(xs, thr, dr)
    b = np.interp(xs, tho, do)
    strip = np.zeros((40, W))
    for i in range(W):
        strip[:20 - int(min(a[i], 200) / 10), i] = 0
        strip[20 - int(min(a[i], 200) / 10):20, i] = 255
        strip[20:20 + int(min(b[i], 200) / 10), i] = 180
    rows.append(strip)
    rows.append(np.full((4, W), 90.0))
    bins = np.arange(A0, A1 + 0.1, 5)
    line = []
    for b0 in bins[:-1]:
        m1 = (thr >= b0) & (thr < b0 + 5)
        m2 = (tho >= b0) & (tho < b0 + 5)
        s1 = dr[m1].sum() * 0.25 / 100
        s2 = do[m2].sum() * 0.25 / 100
        if s1 > 0.5 or s2 > 0.5:
            line.append(f'{int(b0)}:{s1:.0f}/{s2:.0f}')
    print(f'r {r}:', ' '.join(line))
img = np.vstack(rows)
Image.fromarray(img.astype(np.uint8)).save(out)
print('wrote', out)
