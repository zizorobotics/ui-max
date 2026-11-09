"""Measure the shard ring of arena-32412198 on its 2 px art grid: each shard's tip, inner point, axis and widths,
the ring's centre, and the drop shadow's offset. Run from the project root:
    python sketches/chrome-logo/32412198-shard-ring/measure/shards.py
"""
import json
import numpy as np
from PIL import Image

SRC = 'collection/arena/demoscene-logos/32412198-ul16end-png/original.png'
img = np.asarray(Image.open(SRC).convert('RGB')).astype(int)[::2, ::2]   # art pixels (640 x 480)
H, W, _ = img.shape
hexes = lambda c: '#%02x%02x%02x' % tuple(c)
code = img[..., 0] * 65536 + img[..., 1] * 256 + img[..., 2]
def is_(h):
    v = int(h[1:], 16)
    return code == v

GROUND, SHADOW = '#1f1f2f', '#131727'
VIOLETS = ['#1b1b27', '#1f2337', '#272737', '#2b2f3f', '#2f334f', '#373b57', '#3f4367', '#4b4f7b', '#5f5f9b', '#6b6ba7']
crys = np.zeros((H, W), bool)
for h in VIOLETS:
    crys |= is_(h)
shadow = is_(SHADOW)
# the emblem only (the type, hairline and signature sit below art row 305)
crys[305:] = False
shadow[305:] = False

def shift(m, dx, dy):
    o = np.zeros_like(m)
    ys, xs = slice(max(dy, 0), H + min(dy, 0)), slice(max(dx, 0), W + min(dx, 0))
    yd, xd = slice(max(-dy, 0), H + min(-dy, 0)), slice(max(-dx, 0), W + min(-dx, 0))
    o[ys, xs] = m[yd, xd]
    return o

# close the crystal mask over its checker-dithered dark facets (#131727 inside a shard has violet neighbours on both sides)
both_h = shift(crys, 1, 0) & shift(crys, -1, 0)
both_v = shift(crys, 0, 1) & shift(crys, 0, -1)
crys_c = crys | (shadow & (both_h | both_v))
shadow_only = shadow & ~crys_c

# connected components (4-neighbour) of the closed crystal mask
lab = np.zeros((H, W), int)
n = 0
for y0, x0 in zip(*np.nonzero(crys_c)):
    if lab[y0, x0]:
        continue
    n += 1
    stack = [(y0, x0)]
    lab[y0, x0] = n
    while stack:
        y, x = stack.pop()
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < H and 0 <= xx < W and crys_c[yy, xx] and not lab[yy, xx]:
                lab[yy, xx] = n
                stack.append((yy, xx))
sizes = [(k, int((lab == k).sum())) for k in range(1, n + 1)]
big = [k for k, s in sizes if s > 40]
print('components', n, 'big', len(big), [s for k, s in sizes if s > 40])

all_y, all_x = np.nonzero(np.isin(lab, big))
cen0 = np.array([all_x.mean(), all_y.mean()])
shards = []
for k in big:
    ys, xs = np.nonzero(lab == k)
    P = np.stack([xs + 0.5, ys + 0.5], 1)
    d = np.hypot(*(P - cen0).T)
    tip = P[d.argmax()]
    inner = P[d.argmin()]
    shards.append({'k': k, 'n': len(xs), 'tip': tip, 'inner': inner, 'P': P})

# the ring centre: the point closest (least squares) to every shard's axis line (tip → inner point)
A, b = [], []
for s in shards:
    u = s['inner'] - s['tip']; u = u / np.hypot(*u)
    nrm = np.array([-u[1], u[0]])
    A.append(nrm); b.append(nrm @ s['tip'])
A, b = np.array(A), np.array(b)
centre = np.linalg.lstsq(A, b, rcond=None)[0]
out = {'art_px': 2, 'centre_art': centre.round(2).tolist(), 'centre_screen': (centre * 2).round(1).tolist(), 'shards': []}
for s in shards:
    P = s['P']
    tip = s['tip']
    u = s['inner'] - tip; L = np.hypot(*u); u = u / L
    nrm = np.array([-u[1], u[0]])
    along = (P - tip) @ u
    across = (P - tip) @ nrm
    # width profile along the axis (8 slices)
    prof = []
    for a0 in np.linspace(0, along.max(), 9)[:-1]:
        m = (along >= a0) & (along < a0 + along.max() / 8)
        prof.append(round(float(across[m].max() - across[m].min() + 1), 1) if m.any() else 0)
    ang_tip = np.degrees(np.arctan2(-(tip[1] - centre[1]), tip[0] - centre[0]))   # screen degrees, 0 right, CCW
    ang_axis = np.degrees(np.arctan2(-(-u[1]), -u[0]))                              # direction inner → tip
    # how far the axis passes beside the centre (signed: + left of the outward direction)
    w_ = centre - tip
    off = float(-u[0] * w_[1] + u[1] * w_[0])
    rt = float(np.hypot(*(tip - centre)))
    ri = float(np.hypot(*(s['inner'] - centre)))
    out['shards'].append({'tip_art': tip.round(1).tolist(), 'inner_art': s['inner'].round(1).tolist(), 'pixels': s['n'],
        'r_tip': round(rt, 1), 'r_inner': round(ri, 1), 'length': round(float(L), 1), 'tip_angle': round(float(ang_tip), 1),
        'axis_angle': round(float(ang_axis), 1), 'twist': round(float(ang_axis - ang_tip), 1), 'axis_offset': round(off, 1),
        'width_profile_tip_to_inner': prof})
out['shards'].sort(key=lambda s: -s['tip_angle'] % 360)

# the drop shadow's offset: the shift of the closed crystal mask that lands most on shadow pixels and least on ground
ground = is_(GROUND)
ground[305:] = False
best = None
for dy in range(-4, 40):
    for dx in range(-30, 31):
        m = shift(crys_c, dx, dy)
        score = (m & shadow_only).sum() - (m & ground).sum()
        if best is None or score > best[0]:
            best = (int(score), dx, dy)
out['shadow_offset_art'] = [best[1], best[2]]
out['shadow_score'] = best[0]
out['shadow_pixels'] = int(shadow_only.sum())
out['crystal_pixels'] = int(crys_c.sum())
# colours per shard: the share of each violet (to see the tone balance)
tot = {h: int(is_(h)[:305].sum()) for h in VIOLETS + [SHADOW]}
out['colour_counts'] = tot
print(json.dumps(out, indent=1))
json.dump(out, open('sketches/chrome-logo/32412198-shard-ring/measure/shards.json', 'w'), indent=1)
