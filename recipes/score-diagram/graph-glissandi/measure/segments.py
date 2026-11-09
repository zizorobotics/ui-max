"""Straight pen segments from a scan of crossing hairlines (paper-ink-2, arena-195585).

python segments.py <image> <out.json> [--sheet sheet.png]
A skeleton (tools/trace.py) turns a dense mesh of crossing straight lines into a web of cells; this finds the lines:
1. darkness D (paper 0 .. ink 1), the caption band cleared;
2. a bank of line filters (LEN px long, every STEP deg): each pixel's best orientation theta* and its response;
3. per orientation bin (every STEP deg, +-BIN deg wide, overlapping), the ink pixels whose theta* falls in it are split into
   8-connected groups; a group long and thin enough (principal axis, rms across <= THIN px) is one segment, its ends the
   extreme projections on the axis;
4. longest first, a segment mostly lying on (within NEAR px and ANG deg of) one kept already is dropped; collinear pieces
   with a gap under GAP px are joined;
5. segments on the graph paper's rules (horizontal or vertical within 1.5 deg, within 1.2 px of a rule) are dropped: the
   grid is drawn by its own generator.
Writes [{"p": [[x1, y1], [x2, y2]], "ink": mean darkness}] and an optional sheet (segments red over the scan, grey).
"""
import json
import math
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.signal import fftconvolve

LEN, STEP, BIN = 9, 3, 4.0
INK, RESP = 0.25, 0.24
THIN, MINLEN = 1.0, 5.0
NEAR, ANG, COVER = 0.7, 6.0, 0.75
GAP = 3.0
GROW_MAX, EXCESS = 60.0, 0.15
CAPTION_Y = 40
GRID_X0, GRID_Y0, GRID_P = 2.6, 50.1, 53.4


def kernel(theta):
    n = LEN + 2
    k = np.zeros((n, n))
    c = (n - 1) / 2
    t = math.radians(theta)
    for s in np.linspace(-(LEN - 1) / 2, (LEN - 1) / 2, LEN * 4):
        x, y = c + s * math.cos(t), c + s * math.sin(t)
        x0, y0 = int(math.floor(x)), int(math.floor(y))
        fx, fy = x - x0, y - y0
        for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
            if 0 <= x0 + dx < n and 0 <= y0 + dy < n:
                k[y0 + dy, x0 + dx] += w
    return k / k.sum()


def angdiff(a, b):
    d = abs(a - b) % 180.0
    return min(d, 180.0 - d)


def main():
    path, out = sys.argv[1], sys.argv[2]
    g = np.asarray(Image.open(path).convert('L')).astype(np.float64)
    paper = np.percentile(g, 75)
    D = np.clip((paper - g) / max(paper - np.percentile(g, 0.5), 1.0), 0, 1)
    D[:CAPTION_Y] = 0
    thetas = np.arange(0, 180, STEP, dtype=float)
    R = np.stack([fftconvolve(D, kernel(t)[::-1, ::-1], mode='same') for t in thetas])
    best = np.argmax(R, axis=0)
    rmax = np.max(R, axis=0)
    tstar = thetas[best]
    ink = (D > INK) & (rmax > RESP)
    ys, xs = np.nonzero(ink)
    print('ink pixels', len(xs))
    segs = []
    for c in thetas:
        dd = np.minimum(np.abs(tstar - c) % 180, 180 - np.abs(tstar - c) % 180)
        m = ink & (dd <= BIN)
        lab, n = ndi.label(m, structure=np.ones((3, 3)))
        if n == 0:
            continue
        for i, sl in enumerate(ndi.find_objects(lab), start=1):
            yy, xx = np.nonzero(lab[sl] == i)
            if len(xx) < 4:
                continue
            pts = np.stack([xx + sl[1].start + 0.5, yy + sl[0].start + 0.5], axis=1)
            ctr = pts.mean(axis=0)
            u, s, vt = np.linalg.svd(pts - ctr, full_matrices=False)
            d = vt[0]
            proj = (pts - ctr) @ d
            across = (pts - ctr) @ np.array([-d[1], d[0]])
            length = proj.max() - proj.min()
            if length < MINLEN or np.sqrt(np.mean(across ** 2)) > THIN:
                continue
            ang = math.degrees(math.atan2(d[1], d[0])) % 180
            if angdiff(ang, c) > 8:
                continue
            p1 = ctr + d * proj.min()
            p2 = ctr + d * proj.max()
            inkv = float(D[yy + sl[0].start, xx + sl[1].start].mean())
            segs.append({'p1': p1, 'p2': p2, 'ang': ang, 'len': float(length), 'ink': inkv})
    print('candidates', len(segs))
    # grow every piece along its own line while the scan's ink stays on it and off its sides (crossings darken the
    # sides too, so a dense knot stops it); pieces of one line grow to the same ends and the suppression below merges them
    h, w = D.shape

    def samp(xs, ys):
        xs = np.clip(xs - 0.5, 0, w - 1.001)
        ys = np.clip(ys - 0.5, 0, h - 1.001)
        x0 = np.floor(xs).astype(int)
        y0 = np.floor(ys).astype(int)
        fx, fy = xs - x0, ys - y0
        return (D[y0, x0] * (1 - fx) * (1 - fy) + D[y0, x0 + 1] * fx * (1 - fy) + D[y0 + 1, x0] * (1 - fx) * fy
                + D[y0 + 1, x0 + 1] * fx * fy)

    for s in segs:
        d = (s['p2'] - s['p1']) / max(s['len'], 1e-6)
        nrm = np.array([-d[1], d[0]])
        for end, sign in (('p2', 1.0), ('p1', -1.0)):
            p = s[end].copy()
            miss = 0
            grown = 0.0
            while grown < GROW_MAX:
                q = p + sign * d * 0.5
                if not (1 < q[0] < w - 2 and CAPTION_Y < q[1] < h - 2):
                    break
                on = max(samp(np.array([q[0] + o * nrm[0]]), np.array([q[1] + o * nrm[1]]))[0] for o in (-0.5, 0.0, 0.5))
                side = max(samp(np.array([q[0] + o * nrm[0]]), np.array([q[1] + o * nrm[1]]))[0] for o in (-2.5, 2.5))
                if on > INK and on - side > EXCESS:
                    miss = 0
                    s[end] = q.copy()
                elif on > INK:
                    miss += 1          # a crossing: keep going a little
                else:
                    miss += 2
                if miss > 6:
                    break
                p = q
                grown += 0.5
        s['len'] = float(np.linalg.norm(s['p2'] - s['p1']))
    segs.sort(key=lambda s: -s['len'])
    kept = []

    def dist_to(s, q):
        a, b = s['p1'], s['p2']
        ab = b - a
        t = np.clip(((q - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)
        return np.linalg.norm(a + np.outer(t, ab) - q, axis=1) if q.ndim == 2 else None

    for s in segs:
        n = max(2, int(s['len']) + 1)
        q = np.linspace(s['p1'], s['p2'], n)
        covered = np.zeros(n, bool)
        for k in kept:
            if angdiff(k['ang'], s['ang']) > ANG:
                continue
            covered |= dist_to(k, q) <= NEAR
            if covered.mean() >= COVER:
                break
        if covered.mean() < COVER:
            kept.append(s)
    print('after suppression', len(kept))
    # join collinear pieces split at crossings
    joined = True
    while joined:
        joined = False
        for i in range(len(kept)):
            for j in range(i + 1, len(kept)):
                a, b = kept[i], kept[j]
                if angdiff(a['ang'], b['ang']) > 4:
                    continue
                ends = [(a['p1'], b['p1']), (a['p1'], b['p2']), (a['p2'], b['p1']), (a['p2'], b['p2'])]
                gap = min(np.linalg.norm(x - y) for x, y in ends)
                if gap > GAP:
                    continue
                pts = np.array([a['p1'], a['p2'], b['p1'], b['p2']])
                ctr = pts.mean(axis=0)
                t = math.radians((a['ang'] * a['len'] + b['ang'] * b['len']) / (a['len'] + b['len'])
                                 if abs(a['ang'] - b['ang']) < 90 else a['ang'])
                d = np.array([math.cos(t), math.sin(t)])
                off = (pts - ctr) @ np.array([-d[1], d[0]])
                if np.abs(off).max() > 1.0:
                    continue
                proj = (pts - ctr) @ d
                m = {'p1': ctr + d * proj.min(), 'p2': ctr + d * proj.max(), 'ang': math.degrees(t) % 180,
                     'len': float(proj.max() - proj.min()),
                     'ink': (a['ink'] * a['len'] + b['ink'] * b['len']) / (a['len'] + b['len'])}
                kept[i] = m
                kept.pop(j)
                joined = True
                break
            if joined:
                break
    print('after joining', len(kept))

    def on_grid(s):
        if angdiff(s['ang'], 0) <= 1.5:
            y = (s['p1'][1] + s['p2'][1]) / 2
            r = (y - GRID_Y0) / GRID_P
            return abs(r - round(r)) * GRID_P <= 1.2 and s['len'] > 12
        if angdiff(s['ang'], 90) <= 1.5:
            x = (s['p1'][0] + s['p2'][0]) / 2
            r = (x - GRID_X0) / GRID_P
            return abs(r - round(r)) * GRID_P <= 1.2 and s['len'] > 12
        return False

    final = [s for s in kept if not on_grid(s)]
    print('off the grid rules', len(final), ' total length', round(sum(s['len'] for s in final)))
    json.dump([{'p': [[round(float(v), 2) for v in s['p1']], [round(float(v), 2) for v in s['p2']]],
                'ink': round(s['ink'], 3)} for s in final], open(out, 'w'))
    if '--sheet' in sys.argv:
        sheet = sys.argv[sys.argv.index('--sheet') + 1]
        h, w = g.shape
        im = Image.fromarray((128 + g / 2).astype(np.uint8)).convert('RGB').resize((w * 3, h * 3), Image.NEAREST)
        dr = ImageDraw.Draw(im)
        for s in final:
            dr.line([tuple(s['p1'] * 3), tuple(s['p2'] * 3)], fill=(230, 0, 0), width=1)
        im.save(sheet)
        print('wrote', sheet)


main()
