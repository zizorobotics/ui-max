"""segment-detect: fit a heap of straight tapered capsules, each with a two-colour gradient along its axis (an sRGB lerp,
as p5's lerpColor), to a picture, and write them as shape-system capsules in drawing order.

    python capsules.py <image> <out.json> [--box x0 y0 x1 y1] [--mask x0 y0 x1 y1] [--n 45] [--seed 1]
                       [--preview out.png] [--ground r g b] [--passes 2]

1. greedy analysis by synthesis on a half-size canvas twin (the 'primitive' method held to one shape): each new stick is
   placed where the residual is large (random throws, then a hill climb of its ends and radii), its two end colours
   solved in closed form by least squares along its axis, and drawn on top;
2. the order repaired pair by pair: where two sticks overlap, the one whose own gradient matches the picture there is on
   top (a topological sort, heaviest evidence first);
3. each stick refitted at full size against the stack below and above it (its ends, radii and colours), two passes.
The twin is the shape system's: the uneven capsule's distance (lib/engine/wgsl/shapes.js shp_capsule), coverage
clamp(0.5 - d), the colour laid on in display values (the system's gamma "srgb").
"""
import argparse
import json
import math
import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('image')
ap.add_argument('out')
ap.add_argument('--box', type=float, nargs=4, default=None)
ap.add_argument('--mask', type=float, nargs=4, action='append', default=[])
ap.add_argument('--n', type=int, default=45)
ap.add_argument('--seed', type=int, default=1)
ap.add_argument('--preview', default=None)
ap.add_argument('--ground', type=float, nargs=3, default=None)
ap.add_argument('--passes', type=int, default=2)
ap.add_argument('--throws', type=int, default=260)
ap.add_argument('--climb', type=int, default=320)
ap.add_argument('--rmax', type=float, default=18.0)
ap.add_argument('--tau', type=float, default=0.2)  # the greedy's loss is quadratic up to tau (sRGB distance), flat beyond
ap.add_argument('--stop', type=float, default=0.0004)  # stop when a stick gains less than this share of the residual
ap.add_argument('--init', default=None)  # start from a fit (its json): prune, add more sticks, reorder, refit
ap.add_argument('--prune', type=float, default=4.0)  # drop a stick whose removal raises the error by less than this
ap.add_argument('--mask-shadow', action='store_true')  # also leave out pale neutral pixels in --mask boxes (a title's shadow)
args = ap.parse_args()
TAU2 = args.tau ** 2
rng = np.random.default_rng(args.seed)

full = np.asarray(Image.open(args.image).convert('RGB')).astype(np.float64) / 255.0
H, W = full.shape[:2]
if args.box is None:  # the content between letterbox bars: rows whose mean is not near black
    rows = np.where(full.mean((1, 2)) > 0.12)[0]
    box = [0, int(rows[0]), W, int(rows[-1]) + 1]
else:
    box = [int(v) for v in args.box]
valid_full = np.zeros((H, W), bool)
valid_full[box[1]:box[3], box[0]:box[2]] = True
for m in args.mask:  # masked boxes: only their near-white pixels (a white title) and its anti-aliased rim are left out
    from scipy.ndimage import binary_dilation
    x0, y0, x1, y1 = [int(v) for v in m]
    sub = full[y0:y1, x0:x1]
    valid_full[y0:y1, x0:x1] &= ~binary_dilation(sub.min(-1) > 0.9, iterations=1)
    if args.mask_shadow:  # and the title's soft grey shadow: pale neutral pixels
        valid_full[y0:y1, x0:x1] &= ~((sub.max(-1) - sub.min(-1) < 0.08) & (sub.mean(-1) > 0.7))
content = full[box[1]:box[3], box[0]:box[2]]
if args.ground is None:
    q = (content * 255).astype(int) // 4
    keys, counts = np.unique(q.reshape(-1, 3), axis=0, return_counts=True)
    gk = keys[counts.argmax()]
    sel = (q == gk).all(-1)
    ground = content[sel].mean(0)
else:
    ground = np.array(args.ground) / 255.0
print('box', box, 'ground', np.round(ground * 255).astype(int).tolist())


def sd_caps(X, Y, a, b, ra, rb):
    bx, by = b[0] - a[0], b[1] - a[1]
    h = math.hypot(bx, by)
    if h <= abs(ra - rb) + 1e-5:
        return np.minimum(np.hypot(X - a[0], Y - a[1]) - ra, np.hypot(X - b[0], Y - b[1]) - rb)
    ux, uy = bx / h, by / h
    wx, wy = X - a[0], Y - a[1]
    qx = np.abs(-wx * uy + wy * ux)
    qy = wx * ux + wy * uy
    k = (ra - rb) / h
    m = math.sqrt(max(1 - k * k, 0.0))
    kk = -k * qx + m * qy
    return np.where(kk < 0, np.hypot(qx, qy) - ra,
                    np.where(kk > m * h, np.hypot(qx, qy - h) - rb, m * qx + k * qy - ra))


class Grid:
    def __init__(self, img, valid, s):
        self.s = s
        if s > 1:
            hh, ww = img.shape[0] // s * s, img.shape[1] // s * s
            self.img = img[:hh, :ww].reshape(hh // s, s, ww // s, s, 3).mean((1, 3))
            self.valid = valid[:hh, :ww].reshape(hh // s, s, ww // s, s).mean((1, 3)) > 0.99
        else:
            self.img, self.valid = img, valid
        self.h, self.w = self.img.shape[:2]

    def window(self, c):  # pixel window (in this grid) of a capsule in full-size px, with its centres in full px
        (ax, ay), (bx, by), ra, rb = c['a'], c['b'], c['ra'], c['rb']
        s = self.s
        x0 = int(max(math.floor((min(ax - ra, bx - rb) - 2) / s), 0))
        x1 = int(min(math.ceil((max(ax + ra, bx + rb) + 2) / s), self.w))
        y0 = int(max(math.floor((min(ay - ra, by - rb) - 2) / s), 0))
        y1 = int(min(math.ceil((max(ay + ra, by + rb) + 2) / s), self.h))
        if x1 <= x0 or y1 <= y0:
            return None
        X, Y = np.meshgrid((np.arange(x0, x1) + 0.5) * s, (np.arange(y0, y1) + 0.5) * s)
        return (slice(y0, y1), slice(x0, x1)), X, Y

    def layer(self, c, win=None):  # coverage and colour of a capsule over its window
        win = win or self.window(c)
        if win is None:
            return None
        sl, X, Y = win
        d = sd_caps(X, Y, c['a'], c['b'], c['ra'], c['rb']) / self.s
        cov = np.clip(0.5 - d, 0, 1)
        bx, by = c['b'][0] - c['a'][0], c['b'][1] - c['a'][1]
        L2 = max(bx * bx + by * by, 1e-9)
        t = np.clip(((X - c['a'][0]) * bx + (Y - c['a'][1]) * by) / L2, 0, 1)
        col = c['c1'] + t[..., None] * (c['c2'] - c['c1'])
        return sl, cov, col, t


def fit_colours(g, c, under, above_a=None, win=None):
    """the two end colours by least squares over the pixels this capsule covers and shows (closed form)"""
    lay = g.layer(c, win)
    if lay is None:
        return None
    sl, cov, col, t = lay
    vis = (cov > 0.6) & g.valid[sl]
    if above_a is not None:
        vis &= above_a[sl] < 0.4
    if vis.sum() < 6:
        return None
    tt = t[vis]
    A = np.stack([1 - tt, tt], 1)
    tgt = g.img[sl][vis]
    w = np.ones(len(tt))
    for _ in range(3):  # reweighted: pixels of other sticks crossing this one stop pulling its colours
        sw = np.sqrt(w)[:, None]
        sol, *_ = np.linalg.lstsq(A * sw, tgt * sw, rcond=None)
        r2 = ((A @ sol - tgt) ** 2).sum(-1)
        w = 1.0 / (1.0 + r2 / (0.25 * TAU2))
    c['c1'], c['c2'] = np.clip(sol[0], 0, 1), np.clip(sol[1], 0, 1)
    return lay


def gain(g, c, canvas):
    """the change in squared error when c is drawn on canvas (negative is better), over its window"""
    win = g.window(c)
    if win is None:
        return 0.0
    if fit_colours(g, c, canvas, win=win) is None:
        return 0.0
    sl, cov, col, t = g.layer(c, win)
    old = canvas[sl]
    new = old + cov[..., None] * (col - old)
    tgt = g.img[sl]
    v = g.valid[sl]
    en = np.minimum(((new - tgt) ** 2).sum(-1), TAU2)
    eo = np.minimum(((old - tgt) ** 2).sum(-1), TAU2)
    return float((en - eo)[v].sum())


def draw(g, c, canvas):
    lay = g.layer(c)
    if lay is None:
        return
    sl, cov, col, t = lay
    canvas[sl] += cov[..., None] * (col - canvas[sl])


def throw(g, resid):
    p = resid.ravel() / resid.sum()
    i = rng.choice(resid.size, p=p)
    py, px = divmod(i, g.w)
    cx, cy = (px + 0.5) * g.s, (py + 0.5) * g.s
    th = rng.uniform(0, math.pi)
    L = rng.uniform(20, 320)
    off = rng.uniform(-0.5, 0.5) * L
    ux, uy = math.cos(th), math.sin(th)
    cx, cy = cx + off * ux, cy + off * uy
    return {'a': (cx - L / 2 * ux, cy - L / 2 * uy), 'b': (cx + L / 2 * ux, cy + L / 2 * uy),
            'ra': rng.uniform(1.5, args.rmax * 0.8), 'rb': rng.uniform(1.5, args.rmax * 0.8), 'c1': np.zeros(3),
            'c2': np.zeros(3)}


def mutate(c, scale):
    n = dict(c)
    k = rng.integers(0, 4)
    if k == 0:
        n['a'] = (c['a'][0] + rng.normal(0, 6 * scale), c['a'][1] + rng.normal(0, 6 * scale))
    elif k == 1:
        n['b'] = (c['b'][0] + rng.normal(0, 6 * scale), c['b'][1] + rng.normal(0, 6 * scale))
    elif k == 2:
        n['ra'] = float(np.clip(c['ra'] + rng.normal(0, 1.5 * scale), 0.6, args.rmax))
    else:
        n['rb'] = float(np.clip(c['rb'] + rng.normal(0, 1.5 * scale), 0.6, args.rmax))
    n['c1'], n['c2'] = c['c1'].copy(), c['c2'].copy()
    return n


# 1. greedy on the half grid
g2 = Grid(full, valid_full, 2)
canvas = np.empty_like(g2.img)
canvas[:] = ground
caps = []
if args.init:
    unhex = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)]) / 255.0
    for c in json.load(open(args.init))['capsules']:
        caps.append({'a': tuple(c['from']), 'b': tuple(c['to']), 'ra': c['r'][0], 'rb': c['r'][1],
                     'c1': unhex(c['c1']), 'c2': unhex(c['c2'])})
    g1p = Grid(full, valid_full, 1)

    def err1(order):
        cv = np.empty_like(g1p.img)
        cv[:] = ground
        for c in order:
            lay = g1p.layer(c)
            if lay is not None:
                sl, cov, col, t = lay
                cv[sl] += cov[..., None] * (col - cv[sl])
        return float((((cv - g1p.img) ** 2).sum(-1))[g1p.valid].sum())

    base = err1(caps)
    for i in reversed(range(len(caps))):  # prune: sticks the picture does not need
        e = err1(caps[:i] + caps[i + 1:])
        if e - base < args.prune:
            print('pruned stick %d (error +%.2f)' % (i, e - base))
            caps.pop(i)
            base = e
    for c in caps:
        lay = g2.layer(c)
        if lay is not None:
            sl, cov, col, t = lay
            canvas[sl] += cov[..., None] * (col - canvas[sl])
for it in range(args.n):
    resid = ((canvas - g2.img) ** 2).sum(-1) * g2.valid
    total = resid.sum()
    best, bg = None, 0.0
    for _ in range(args.throws):
        c = throw(g2, resid)
        v = gain(g2, c, canvas)
        if v < bg:
            best, bg = c, v
    if best is None:
        break
    for j in range(args.climb):
        n = mutate(best, 1.0 if j < args.climb * 0.6 else 0.4)
        v = gain(g2, n, canvas)
        if v < bg:
            best, bg = n, v
    if -bg < args.stop * total and it > 10:
        break
    gain(g2, best, canvas)
    draw(g2, best, canvas)
    caps.append(best)
    print('stick %2d  gain %8.2f  of residual %8.1f  len %5.1f  r %4.1f %4.1f' % (
        len(caps), -bg, total, math.hypot(best['b'][0] - best['a'][0], best['b'][1] - best['a'][1]), best['ra'], best['rb']))

# 2. the order, pair by pair
g1 = Grid(full, valid_full, 1)


def render(g, order):
    cv = np.empty_like(g.img)
    cv[:] = ground
    for c in order:
        draw(g, c, cv)
    return cv


def pair_order(g, cs):
    n = len(cs)
    lays = [g.layer(c) for c in cs]
    votes = np.zeros((n, n))
    for i in range(n):
        for j in range(i + 1, n):
            li, lj = lays[i], lays[j]
            if li is None or lj is None:
                continue
            si, sj = li[0], lj[0]
            y0, y1 = max(si[0].start, sj[0].start), min(si[0].stop, sj[0].stop)
            x0, x1 = max(si[1].start, sj[1].start), min(si[1].stop, sj[1].stop)
            if y1 <= y0 or x1 <= x0:
                continue
            ci = li[1][y0 - si[0].start:y1 - si[0].start, x0 - si[1].start:x1 - si[1].start]
            cj = lj[1][y0 - sj[0].start:y1 - sj[0].start, x0 - sj[1].start:x1 - sj[1].start]
            both = (ci > 0.9) & (cj > 0.9) & g.valid[y0:y1, x0:x1]
            if both.sum() < 4:
                continue
            tgt = g.img[y0:y1, x0:x1][both]
            ei = ((li[2][y0 - si[0].start:y1 - si[0].start, x0 - si[1].start:x1 - si[1].start][both] - tgt) ** 2).sum(-1)
            ej = ((lj[2][y0 - sj[0].start:y1 - sj[0].start, x0 - sj[1].start:x1 - sj[1].start][both] - tgt) ** 2).sum(-1)
            w = float(np.abs(ei - ej).sum())
            if ei.sum() < ej.sum():
                votes[i, j] += w  # i over j
            else:
                votes[j, i] += w
    # topological sort: repeatedly take the stick with the least evidence of being over a remaining one (bottom first)
    left = list(range(n))
    out = []
    while left:
        scores = [sum(votes[i, j] for j in left if j != i) for i in left]
        k = left[int(np.argmin(scores))]
        out.append(k)
        left.remove(k)
    return [cs[k] for k in out]


def err(g, cv):
    return float((((cv - g.img) ** 2).sum(-1))[g.valid].sum())


e_greedy = err(g1, render(g1, caps))
caps2 = pair_order(g1, caps)
e_order = err(g1, render(g1, caps2))
print('full-size error: greedy order %.1f, pair order %.1f' % (e_greedy, e_order))
if e_order < e_greedy:
    caps = caps2

# 3. refit each stick against the stack below and above it
for p in range(args.passes):
    for i in range(len(caps)):
        below = render(g1, caps[:i])
        # the sticks above as one premultiplied layer ('over' from the back)
        prem = np.zeros_like(g1.img)
        alpha = np.zeros(g1.img.shape[:2])
        for c in caps[i + 1:]:
            lay = g1.layer(c)
            if lay is None:
                continue
            sl, cov, col, t = lay
            prem[sl] = cov[..., None] * col + (1 - cov[..., None]) * prem[sl]
            alpha[sl] = cov + (1 - cov) * alpha[sl]

        def score(c):
            win = g1.window(c)
            if win is None or fit_colours(g1, c, below, alpha, win) is None:
                return None
            cv = below.copy()
            draw(g1, c, cv)
            fin = prem + (1 - alpha[..., None]) * cv
            return err(g1, fin)

        cur = caps[i]
        s0 = score(cur)
        if s0 is None:
            continue
        for j in range(140):
            n = mutate(cur, 0.5 if j < 90 else 0.2)
            s = score(n)
            if s is not None and s < s0:
                cur, s0 = n, s
        score(cur)
        caps[i] = cur
    print('pass %d: full-size error %.1f' % (p + 1, err(g1, render(g1, caps))))

final = render(g1, caps)
print('final error %.1f, rms %.4f over %d px' % (err(g1, final), math.sqrt(err(g1, final) / g1.valid.sum() / 3),
                                                g1.valid.sum()))
hexc = lambda v: '#%02x%02x%02x' % tuple(int(round(x * 255)) for x in np.clip(v, 0, 1))
out = {'box': box, 'ground': hexc(ground), 'capsules': [
    {'from': [round(c['a'][0], 2), round(c['a'][1], 2)], 'to': [round(c['b'][0], 2), round(c['b'][1], 2)],
     'r': [round(c['ra'], 2), round(c['rb'], 2)], 'c1': hexc(c['c1']), 'c2': hexc(c['c2'])} for c in caps]}
json.dump(out, open(args.out, 'w'), indent=1)
print('wrote', len(caps), 'capsules to', args.out)
if args.preview:
    pv = full.copy()
    pv[box[1]:box[3], box[0]:box[2]] = final[box[1]:box[3], box[0]:box[2]]
    Image.fromarray((np.clip(np.concatenate([full, pv], 1), 0, 1) * 255 + 0.5).astype(np.uint8)).save(args.preview)
