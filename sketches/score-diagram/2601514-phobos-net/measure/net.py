"""Read arena-2601514 (the Phobos net poster) into data, at full size (2369 x 3145):
- net.json: the net's outline (one closed polygon), its red and orange edge runs (polylines), the dots, the label boxes;
- lines.png: the black graticule (and the scale bar) as dark lines on white, for tools/trace.py --dark;
- route.png: the magenta route, dark on white, for tools/trace.py --dark.
Run: python sketches/score-diagram/2601514-phobos-net/measure/net.py
"""
import os
import sys
import json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import hand as Hd  # noqa: E402  (rdp)

REF = os.path.join(ROOT, 'collection', 'arena', 'creative-technologies-4m3a2ffks9c', '2601514-phobos-maxridge-poster-1-jpg',
                   'original.jpg')
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
H, W = img.shape[:2]
r, g, b = img[..., 0], img[..., 1], img[..., 2]
mx, mn = img.max(axis=2), img.min(axis=2)
print('size', W, H)

white = mn > 232
inside = ~white
lab, n = ndi.label(inside)
sizes = ndi.sum(inside, lab, range(1, n + 1))
big = int(np.argmax(sizes)) + 1
net = ndi.binary_fill_holes(lab == big)
net = ndi.binary_opening(net, iterations=1)
print('net area share', round(float(net.mean()), 4))

red = (r > 170) & (g < 95) & (b < 95)
orange = (r > 170) & (g > 105) & (g < 200) & (b < 150) & (r - b > 70)
green = (g > r + 30) & (g > b + 25) & (g > 120)
magenta = (r > 160) & (b > 160) & (g < 120)
dark = mx < 70


def trace_boundary(mask):
    ys, xs = np.nonzero(mask)
    k = np.lexsort((xs, ys))[0]
    start = (int(ys[k]), int(xs[k]))
    dirs = [(-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)]
    pts = [start]
    cur = start
    back = 6
    for _ in range(200000):
        found = None
        for s in range(8):
            d = (back + s) % 8
            yy, xx = cur[0] + dirs[d][0], cur[1] + dirs[d][1]
            if 0 <= yy < mask.shape[0] and 0 <= xx < mask.shape[1] and mask[yy, xx]:
                found = (yy, xx, d)
                break
        if found is None:
            break
        cur = (found[0], found[1])
        back = (found[2] + 6) % 8
        if cur == start and len(pts) > 2:
            break
        pts.append(cur)
    return np.array([[p[1] + 0.5, p[0] + 0.5] for p in pts])


bd = trace_boundary(net)
print('boundary points', len(bd))
# smooth along the closed chain
def smooth_closed(p, s):
    n = len(p)
    k = int(3 * s)
    w = np.exp(-0.5 * (np.arange(-k, k + 1) / s) ** 2)
    w /= w.sum()
    out = np.zeros_like(p)
    for j, wj in zip(range(-k, k + 1), w):
        out += wj * np.roll(p, -j, axis=0)
    return out


sb = smooth_closed(bd, 1.5)
# edge colour of each boundary point: the coloured line lies just inside the outline
ri = ndi.binary_dilation(red, iterations=2)
oi = ndi.binary_dilation(orange, iterations=2)
cls = np.zeros(len(bd), int)
for i, (x, y) in enumerate(bd):
    xi, yi = int(x), int(y)
    y0, y1, x0, x1 = max(yi - 4, 0), min(yi + 5, H), max(xi - 4, 0), min(xi + 5, W)
    nr = red[y0:y1, x0:x1].sum()
    no = orange[y0:y1, x0:x1].sum()
    cls[i] = 1 if nr > no else (2 if no > 0 else 0)
# majority over a window, closed
win = 25
oh = np.stack([(cls == c).astype(float) for c in (0, 1, 2)], axis=1)
acc = np.zeros_like(oh)
for j in range(-win, win + 1):
    acc += np.roll(oh, -j, axis=0)
cls2 = np.argmax(acc[:, 1:], axis=1) + 1
print('edge points red', int((cls2 == 1).sum()), 'orange', int((cls2 == 2).sum()))
# runs of one class along the closed chain
change = np.nonzero(cls2 != np.roll(cls2, 1))[0]
runs = []
if len(change) == 0:
    runs.append((int(cls2[0]), np.vstack([sb, sb[:1]])))
else:
    for a, z in zip(change, np.roll(change, -1)):
        idx = np.arange(a, z if z > a else z + len(sb)) % len(sb)
        idx = np.append(idx, (idx[-1] + 1) % len(sb))
        runs.append((int(cls2[a]), sb[idx]))
edge_runs = []
for c, p in runs:
    if len(p) < 3:
        continue
    q = p[Hd.rdp(p, 0.6)]
    edge_runs.append({'colour': 'red' if c == 1 else 'orange', 'points': [[round(float(x), 2), round(float(y), 2)] for x, y in q]})
closed = np.vstack([sb, sb[:1]])
outline = closed[Hd.rdp(closed, 0.6)]
print('outline points after rdp', len(outline), 'runs', len(edge_runs))
# line widths
print('red px', int(red.sum()), 'orange px', int(orange.sum()), 'per boundary px', round(float((red.sum() + orange.sum()) / len(bd)), 2))


def blobs(mask, min_area, max_area, opening=0):
    m = ndi.binary_opening(mask, iterations=opening) if opening else mask
    lb, k = ndi.label(m)
    out = []
    for i, sl in enumerate(ndi.find_objects(lb)):
        area = int((lb[sl] == i + 1).sum())
        if min_area <= area <= max_area:
            ys, xs = np.nonzero(lb[sl] == i + 1)
            cy, cx = ys.mean() + sl[0].start + 0.5, xs.mean() + sl[1].start + 0.5
            rad = float(np.sqrt(area / np.pi))
            out.append([round(float(cx), 1), round(float(cy), 1), round(rad, 2)])
    return out


dots = {
    'red': blobs(red, 60, 2000, opening=3),
    'orange': blobs(orange, 30, 2000, opening=3),
    'green': blobs(ndi.binary_fill_holes(green), 150, 5000),
}
# white notch discs: white components enclosed by orange rims (small, compact)
wl, wk = ndi.label(white)
wd = []
for i, sl in enumerate(ndi.find_objects(wl)):
    area = int((wl[sl] == i + 1).sum())
    hgt, wid = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    if 40 <= area <= 1500 and max(hgt, wid) < 50 and min(hgt, wid) > 0.6 * max(hgt, wid):
        ys, xs = np.nonzero(wl[sl] == i + 1)
        cy, cx = ys.mean() + sl[0].start + 0.5, xs.mean() + sl[1].start + 0.5
        # rim: orange pixels round it
        y0, y1, x0, x1 = int(cy) - 25, int(cy) + 25, int(cx) - 25, int(cx) + 25
        if orange[max(y0, 0):y1, max(x0, 0):x1].sum() > 30:
            wd.append([round(float(cx), 1), round(float(cy), 1), round(float(np.sqrt(area / np.pi)), 2)])
dots['white'] = wd
for k, v in dots.items():
    print('dots', k, len(v), v[:12])

# labels: dark components outside the net (dilated), grouped by proximity
outside = ~ndi.binary_dilation(net, iterations=6)
lab_mask = dark & outside
grp = ndi.binary_dilation(lab_mask, iterations=12)
gl, gk = ndi.label(grp)
labels = []
for i, sl in enumerate(ndi.find_objects(gl)):
    m = (gl[sl] == i + 1) & lab_mask[sl]
    if m.sum() < 40:
        continue
    ys, xs = np.nonzero(m)
    labels.append([int(xs.min() + sl[1].start), int(ys.min() + sl[0].start), int(xs.max() + sl[1].start + 1), int(ys.max() + sl[0].start + 1), int(m.sum())])
labels.sort(key=lambda t: (t[1], t[0]))
print('dark label boxes (x0 y0 x1 y1 area):')
for t in labels:
    print('  ', t)
# green labels outside the net
gm = green & outside
gg = ndi.binary_dilation(gm, iterations=10)
gl2, gk2 = ndi.label(gg)
glabels = []
for i, sl in enumerate(ndi.find_objects(gl2)):
    m = (gl2[sl] == i + 1) & gm[sl]
    if m.sum() < 80:
        continue
    ys, xs = np.nonzero(m)
    glabels.append([int(xs.min() + sl[1].start), int(ys.min() + sl[0].start), int(xs.max() + sl[1].start + 1), int(ys.max() + sl[0].start + 1), int(m.sum())])
print('green label boxes:', glabels)

# graticule: dark thin lines inside the net (away from the edge) and the scale bar outside
core = ndi.binary_erosion(net, iterations=6)
lines = (mx < 88) & core
print('graticule dark px inside', int(lines.sum()))
canvas = np.full((H, W), 255, np.uint8)
canvas[lines] = 0
Image.fromarray(canvas).save(os.path.join(HERE, 'lines.png'))
rc = np.full((H, W), 255, np.uint8)
rc[magenta] = 0
Image.fromarray(rc).save(os.path.join(HERE, 'route.png'))
print('magenta px', int(magenta.sum()))

# net mask for the piece (the relief's extent), as a white-on-black PNG
Image.fromarray((net * 255).astype(np.uint8)).save(os.path.join(HERE, 'net_mask.png'))
# relief statistics inside the net core
rel = img[core & ~dark & ~magenta].mean(axis=1)
print('relief grey percentiles 1 5 25 50 75 95 99:', np.round(np.percentile(rel, [1, 5, 25, 50, 75, 95, 99]), 1))
json.dump({'size': [W, H], 'outline': [[round(float(x), 2), round(float(y), 2)] for x, y in outline], 'edges': edge_runs,
           'dots': dots, 'labels': labels, 'green_labels': glabels}, open(os.path.join(HERE, 'net.json'), 'w'))
print('written net.json')
