"""arena-6854185 (1957 Disney chart): measures the chart so it can be written and ruled again.
- phrases: the lettering's marks (small ink components) clustered into phrases; per phrase its angle (the arrow it rides)
  and its UNTURNED ink box centred where it sits (what a strokes text item takes with "angle"), plus a numbered sheet;
- rules: the straight ruled lines (boxes, arrows) by a Hough transform on the ink that is not lettering, as segments
  [x0, y0, x1, y1] with their pen width, and which ends carry an arrowhead.
The geometry is taken from the reference (recorded as "source"); the pen, the hand and the paper are the engine's.

python sketches/score-diagram/6854185-disney-chart/measure.py [sheet.png]   (from the repo root; writes measured.json here)
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[2] / 'collection' / 'arena' / 'diagrams-of-thought' / '6854185-1957-walt-disney-flywheel' / 'original.jpg'
INK = 0.5            # luma below this is ink (paper ~0.83, ink ~0.2)
LETTER_MAX = 15      # a lettering mark fits in this many px
JOIN = 15.5          # marks closer than this (centre to centre) are one phrase
MIN_RUN = 26         # a ruled line is at least this long
AX_DEG, AX_OFF, AX_GAP = 7.0, 4.5, 16.0   # words on one axis: angle, offset from it, gap between them (px)


def main():
    g = np.asarray(Image.open(SRC).convert('L'), np.float64) / 255.0
    h, w = g.shape
    ink = g < INK
    lab, n = ndi.label(ink, structure=np.ones((3, 3), bool))
    objs = ndi.find_objects(lab)
    letters, big = [], np.zeros_like(ink)
    for k, sl in enumerate(objs, start=1):
        ys, xs = sl
        hh, ww = ys.stop - ys.start, xs.stop - xs.start
        area = int((lab[sl] == k).sum())
        if max(hh, ww) <= LETTER_MAX and area >= 4:
            yy, xx = np.nonzero(lab[sl] == k)
            letters.append({'k': k, 'c': (float(xx.mean() + xs.start + 0.5), float(yy.mean() + ys.start + 0.5)),
                            'box': (xs.start, ys.start, xs.stop, ys.stop)})
        elif max(hh, ww) > LETTER_MAX:
            big[sl] |= lab[sl] == k

    # phrases: single linkage of letter marks
    C = np.array([l['c'] for l in letters])
    parent = list(range(len(letters)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for i in range(len(letters)):
        d = np.hypot(C[:, 0] - C[i, 0], C[:, 1] - C[i, 1])
        for j in np.flatnonzero((d < JOIN) & (np.arange(len(letters)) > i)):
            parent[find(i)] = find(int(j))
    groups = {}
    for i in range(len(letters)):
        groups.setdefault(find(i), []).append(i)
    phrases = []
    for members in groups.values():
        if len(members) < 2:
            continue
        pts = []
        for i in members:
            x0, y0, x1, y1 = letters[i]['box']
            pts += [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
        P = np.array(pts, np.float64)
        cen = C[members].mean(axis=0)
        if len(members) >= 2:
            u, s, vt = np.linalg.svd(C[members] - cen)
            ax = vt[0]
        else:
            ax = np.array([1.0, 0.0])
        if ax[0] < 0 or (abs(ax[0]) < 1e-6 and ax[1] < 0):
            ax = -ax
        ang = math.degrees(math.atan2(ax[1], ax[0]))          # screen degrees, clockwise (y down)
        if ang > 90:
            ang -= 180
        if ang < -90:
            ang += 180
        a = math.radians(ang)
        ux, uy, nx, ny = math.cos(a), math.sin(a), -math.sin(a), math.cos(a)
        s_ = (P[:, 0] - cen[0]) * ux + (P[:, 1] - cen[1]) * uy
        t_ = (P[:, 0] - cen[0]) * nx + (P[:, 1] - cen[1]) * ny
        mid_s, mid_t = (s_.min() + s_.max()) / 2, (t_.min() + t_.max()) / 2
        cx, cy = cen[0] + mid_s * ux + mid_t * nx, cen[1] + mid_s * uy + mid_t * ny
        L, H = s_.max() - s_.min(), t_.max() - t_.min()
        phrases.append({'id': len(phrases), 'n': len(members), 'centre': [round(cx, 1), round(cy, 1)], 'angle': round(ang, 1),
                        'box': [round(cx - L / 2, 1), round(cy - H / 2, 1), round(cx + L / 2, 1), round(cy + H / 2, 1)],
                        'len': round(L, 1), 'height': round(H, 1)})
    # second pass: words that lie on one axis (angles within AX_DEG, the other's centre within AX_OFF px of the axis, the
    # gap between their ends under AX_GAP px) are one phrase
    def ends(p):
        a = math.radians(p['angle'])
        cx, cy = p['centre']
        return (cx - p['len'] / 2 * math.cos(a), cy - p['len'] / 2 * math.sin(a)), (cx + p['len'] / 2 * math.cos(a), cy + p['len'] / 2 * math.sin(a))

    def merge(p, q):
        (a0, a1), (b0, b1) = ends(p), ends(q)
        pts = [a0, a1, b0, b1]
        ang = math.radians(p['angle'] if p['len'] >= q['len'] else q['angle'])
        ux, uy = math.cos(ang), math.sin(ang)
        cen = ((p['centre'][0] * p['len'] + q['centre'][0] * q['len']) / (p['len'] + q['len']),
               (p['centre'][1] * p['len'] + q['centre'][1] * q['len']) / (p['len'] + q['len']))
        s = [(x - cen[0]) * ux + (y - cen[1]) * uy for x, y in pts]
        mid = (min(s) + max(s)) / 2
        L, H = max(s) - min(s), max(p['height'], q['height'])
        cx, cy = cen[0] + mid * ux, cen[1] + mid * uy
        return {'id': 0, 'n': p['n'] + q['n'], 'centre': [round(cx, 1), round(cy, 1)], 'angle': round(math.degrees(ang), 1),
                'box': [round(cx - L / 2, 1), round(cy - H / 2, 1), round(cx + L / 2, 1), round(cy + H / 2, 1)],
                'len': round(L, 1), 'height': round(H, 1)}

    changed = True
    while changed:
        changed = False
        for i in range(len(phrases)):
            for j in range(i + 1, len(phrases)):
                p, q = phrases[i], phrases[j]
                da = abs((p['angle'] - q['angle'] + 90) % 180 - 90)
                if da > AX_DEG and min(p['len'], q['len']) > 18:
                    continue
                ref = p if p['len'] >= q['len'] else q
                oth = q if ref is p else p
                a = math.radians(ref['angle'])
                ux, uy = math.cos(a), math.sin(a)
                dx, dy = oth['centre'][0] - ref['centre'][0], oth['centre'][1] - ref['centre'][1]
                off = abs(-dx * uy + dy * ux)
                along = abs(dx * ux + dy * uy) - ref['len'] / 2 - oth['len'] / 2
                if off <= AX_OFF and along <= AX_GAP:
                    phrases[i] = merge(p, q)
                    phrases.pop(j)
                    changed = True
                    break
            if changed:
                break
    phrases.sort(key=lambda p: (round(p['centre'][1] / 40), p['centre'][0]))
    for k, p in enumerate(phrases):
        p['id'] = k

    # rules: Hough on the non-lettering ink, thinned to a centre line per run
    line_ink = big.copy()
    ys, xs = np.nonzero(line_ink)
    thetas = np.deg2rad(np.arange(0, 180, 0.5))
    diag = int(math.hypot(h, w)) + 1
    acc = np.zeros((len(thetas), 2 * diag + 1), np.int32)
    cos_t, sin_t = np.cos(thetas), np.sin(thetas)
    for ti in range(len(thetas)):
        rho = np.round(xs * cos_t[ti] + ys * sin_t[ti]).astype(np.int64) + diag
        acc[ti] += np.bincount(rho, minlength=2 * diag + 1)
    segs = []
    used = np.zeros_like(line_ink)
    order = np.argsort(acc, axis=None)[::-1]
    for flat in order[:4000]:
        ti, ri = np.unravel_index(flat, acc.shape)
        if acc[ti, ri] < MIN_RUN:
            break
        th, rho = thetas[ti], ri - diag
        # walk the line, collecting covered points (within 1.2 px of it) not yet used
        c, s = math.cos(th), math.sin(th)
        dx, dy = -s, c
        x0, y0 = rho * c, rho * s
        tmin, tmax = -diag, diag
        ts = np.arange(tmin, tmax, 0.5)
        px, py = x0 + ts * dx, y0 + ts * dy
        inside = (px >= 0) & (px < w - 1) & (py >= 0) & (py < h - 1)
        ts, px, py = ts[inside], px[inside], py[inside]
        if not len(ts):
            continue
        hit = np.zeros(len(ts), bool)
        for o in (-1.0, -0.5, 0.0, 0.5, 1.0):
            qx = np.clip(np.round(px + o * c).astype(int), 0, w - 1)
            qy = np.clip(np.round(py + o * s).astype(int), 0, h - 1)
            hit |= line_ink[qy, qx] & ~used[qy, qx]
        # runs with gaps up to 3 px bridged
        hit = ndi.binary_closing(hit, np.ones(7, bool))
        edges = np.flatnonzero(np.diff(np.concatenate([[0], hit.astype(np.int8), [0]])))
        for a, b in zip(edges[::2], edges[1::2]):
            if (b - a) * 0.5 < MIN_RUN:
                continue
            xa, ya, xb, yb = px[a], py[a], px[b - 1], py[b - 1]
            # the pen: ink across the line at the run's middle
            m = (a + b) // 2
            prof = [g[int(round(py[m] + o * c)), int(round(px[m] + o * s))] if 0 <= int(round(py[m] + o * c)) < h and 0 <= int(round(px[m] + o * s)) < w else 1.0 for o in np.arange(-3, 3.01, 0.5)]
            width = 0.5 * sum(1 for v in prof if v < INK)
            segs.append([round(float(xa), 1), round(float(ya), 1), round(float(xb), 1), round(float(yb), 1), round(max(width, 1.0), 2)])
            for t in range(a, b):
                for o in np.arange(-2.5, 2.51, 0.5):
                    qx, qy = int(round(px[t] + o * c)), int(round(py[t] + o * s))
                    if 0 <= qx < w and 0 <= qy < h:
                        used[qy, qx] = True
    # arrowheads: an end with a wide blob of ink just inside it
    for sgm in segs:
        x0, y0, x1, y1, _ = sgm
        L = math.hypot(x1 - x0, y1 - y0)
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        heads = []
        for (ex, ey, sx) in ((x0, y0, 1), (x1, y1, -1)):
            mass = 0
            for t in np.arange(1.0, 9.0, 1.0):
                for o in (-3.5, -2.5, 2.5, 3.5):
                    qx = int(round(ex + sx * t * ux - o * uy))
                    qy = int(round(ey + sx * t * uy + o * ux))
                    if 0 <= qx < w and 0 <= qy < h and g[qy, qx] < INK:
                        mass += 1
            heads.append(mass)
        sgm.append(heads)

    # the written phrases (phrases.json: { text, from, to } read off the picture by eye, a few px is enough): each is
    # snapped to the lettering marks in a corridor along from -> to; its angle and unturned box come from those marks
    written = []
    spec = HERE / 'phrases.json'
    if spec.exists():
        for ph in json.loads(spec.read_text(encoding='utf-8')):
            (fx, fy), (tx, ty) = ph['from'], ph['to']
            L0 = math.hypot(tx - fx, ty - fy)
            ux, uy = (tx - fx) / L0, (ty - fy) / L0
            nx, ny = -uy, ux
            inside = []
            for i, l in enumerate(letters):
                dx, dy = l['c'][0] - fx, l['c'][1] - fy
                s, t = dx * ux + dy * uy, dx * nx + dy * ny
                if -10 <= s <= L0 + 10 and abs(t) <= ph.get('corridor', 8):
                    inside.append(i)
            ang = math.degrees(math.atan2(uy, ux))
            if len(inside) >= 4 and not ph.get('keepAngle'):
                Cm = C[inside]
                cen0 = Cm.mean(axis=0)
                _, _, vt = np.linalg.svd(Cm - cen0)
                ax = vt[0] if vt[0][0] * ux + vt[0][1] * uy >= 0 else -vt[0]
                ang = math.degrees(math.atan2(ax[1], ax[0]))
            a = math.radians(ang)
            ux, uy, nx, ny = math.cos(a), math.sin(a), -math.sin(a), math.cos(a)
            pts = []
            for i in inside:
                x0, y0, x1, y1 = letters[i]['box']
                pts += [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
            if not pts:
                pts = [(fx, fy - 5), (tx, ty + 5)]
            P = np.array(pts, np.float64)
            s_ = (P[:, 0] - fx) * ux + (P[:, 1] - fy) * uy
            t_ = (P[:, 0] - fx) * nx + (P[:, 1] - fy) * ny
            ms, mt = (s_.min() + s_.max()) / 2, (t_.min() + t_.max()) / 2
            cx, cy = fx + ms * ux + mt * nx, fy + ms * uy + mt * ny
            Lw, Hh = s_.max() - s_.min(), t_.max() - t_.min()
            written.append({'text': ph['text'], 'marks': len(inside), 'centre': [round(cx, 2), round(cy, 2)], 'angle': round(ang, 2),
                            'box': [round(cx - Lw / 2, 2), round(cy - Hh / 2, 2), round(cx + Lw / 2, 2), round(cy + Hh / 2, 2)],
                            **({'size': ph['size']} if 'size' in ph else {}), **({'style': ph['style']} if 'style' in ph else {})})

    out = {'source': SRC.name, 'size': [w, h], 'phrases': phrases, 'written': written, 'rules': segs}
    (HERE / 'measured.json').write_text(json.dumps(out), encoding='utf-8')
    print(len(letters), 'letter marks;', len(phrases), 'phrases;', len(segs), 'ruled segments;', len(written), 'written')
    for wr in written:
        print('  ', wr['marks'], wr['angle'], wr['box'], wr['text'])
    if len(sys.argv) > 1:
        im = Image.open(SRC).convert('RGB')
        d = ImageDraw.Draw(im)
        for x0, y0, x1, y1, wd, hd in segs:
            d.line([x0, y0, x1, y1], fill=(0, 160, 255), width=1)
        for p in (written or phrases):
            p.setdefault('id', p.get('text', '')[:10])
            b = p['box']
            cx, cy = p['centre']
            a = math.radians(p['angle'])
            corners = []
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                lx, ly = sx * (b[2] - b[0]) / 2, sy * (b[3] - b[1]) / 2
                corners.append((cx + lx * math.cos(a) - ly * math.sin(a), cy + lx * math.sin(a) + ly * math.cos(a)))
            d.polygon(corners, outline=(255, 0, 0))
            d.text((cx - 4, cy - 14), str(p['id']), fill=(200, 0, 160))
        im.save(sys.argv[1])


main()
