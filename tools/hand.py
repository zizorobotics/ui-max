"""Handwriting: find it in a picture, capture a writer's hand from it, and see how close a written copy comes. No GPU.

  python tools/hand.py find <ref> [--sheet sheet.png] [--region x0,y0,x1,y1]
      candidate lines of writing: each line's box, letter size, slant, pen width and how joined it is, numbered on a
      contact sheet for a bot to read
  python tools/hand.py capture <ref> --line "x0,y0,x1,y1:the text of that line" [--line ...] [--lines lines.json]
                               [--name NAME] [--out hand.json] [--sheet sheet.png] [--keep 4] [--base hand]
      the writer's hand (hand.json, which the strokes `text` generator writes with): every letter it can trust, several
      real instances each, as upright centre lines with the pen's relative width; the writer's proportions, slant,
      spacing, pen, ink and how often letters join; and every word's ink box on the page, to write a copy into
  python tools/hand.py score <ref> <paths.json> --line "x0,y0,x1,y1" [--line ...] [--pen PX] [--sheet side.png]
      how close written paths (page px) come to the picture's writing in those boxes: the share of the picture's centre
      line the written one passes within a pen of (recall), the share of the written line on the picture's (precision)
  python tools/hand.py render <paths.json> <out.png> [--size W,H] [--pen PX] [--ink #hex] [--paper #hex]
      draw written paths (writeText's, page px, [x, y, pressure] points) on the CPU: a quick look without the GPU

<ref> is a collection item ('arena-<id>') or an image path. Boxes are page pixels, x right, y down, edges at whole numbers.
A line's box holds all of its ink (ascenders and descenders too); its text is what a reader sees there, one space between
words. Capture finds the slant (the shear that stands the strokes upright), cuts the line into words at its widest gaps
(as many as the text has spaces) and each word into letters where the ink is thinnest near where each letter should end,
traces each letter's centre line through the skeleton of its ink (strokes continue straight through crossings), and keeps
the instances of each letter that agree with each other.
"""
import argparse, json, math, re, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boxes as B  # noqa: E402

# ---------------------------------------------------------------- letters: classes and rough widths (a prior only)
XH = set('acemnorsuvwxzı')            # x-height letters: their tops give the x-height line
ASC = set('bdfhklt')                   # ascenders (t is shorter: only as a fallback)
DESC = set('gjpqy')                    # descenders
CAPS = set('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
PUNCT = set('.,;:!?\'"’‘“”-–—()[]/\\|&+=*#%$@<>~°×·…')
WIDE = {'m': 1.45, 'w': 1.35, 'M': 1.6, 'W': 1.65}
NARROW = {'i': 0.35, 'j': 0.45, 'l': 0.35, 't': 0.55, 'f': 0.6, 'r': 0.6, 'I': 0.45, '1': 0.5, 'J': 0.9,
          "'": 0.25, '’': 0.25, '.': 0.25, ',': 0.25, '!': 0.3, ':': 0.25, ';': 0.25, '|': 0.3, '(': 0.5, ')': 0.5,
          '-': 0.6, '/': 0.7, '"': 0.45, '“': 0.45, '”': 0.45}


def prior_width(ch):
    """a letter's rough width in x-heights, only to say where each letter should end before the ink says"""
    if ch in WIDE:
        return WIDE[ch]
    if ch in NARROW:
        return NARROW[ch]
    if ch.isupper():
        return 1.2
    if ch.isdigit():
        return 0.95
    return 0.92


# ---------------------------------------------------------------- ink
def darkness(g, size):
    """how dark each pixel is against the paper around it (0 paper .. 1 ink): the paper is the region closed over its
    strokes (a grey closing wider than any stroke) and smoothed"""
    s = max(9, int(size) | 1)
    bg = ndi.gaussian_filter(ndi.grey_closing(g, size=(s, s)), s / 3)
    return np.clip((bg - g) / np.maximum(bg, 0.05), 0, 1)


def otsu(v):
    """Otsu's threshold of values in 0..1"""
    h, edges = np.histogram(v, bins=128, range=(0, 1))
    p = h.astype(np.float64) / max(h.sum(), 1)
    w0 = np.cumsum(p)
    mu = np.cumsum(p * (edges[:-1] + edges[1:]) / 2)
    mt = mu[-1]
    with np.errstate(divide='ignore', invalid='ignore'):
        sb = (mt * w0 - mu) ** 2 / (w0 * (1 - w0))
    sb[~np.isfinite(sb)] = 0
    return float(edges[int(np.argmax(sb)) + 1])


def oklab(rgb):
    """sRGB 0..1 → OKLab (L, a, b), per pixel"""
    c = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    lms = np.cbrt(c @ np.array([[0.4122214708, 0.5363325363, 0.0514459929],
                                [0.2119034982, 0.6806995451, 0.1073969566],
                                [0.0883024619, 0.2817188376, 0.6299787005]]).T)
    return lms @ np.array([[0.2104542553, 0.7936177850, -0.0040720468],
                           [1.9779984951, -2.4285922050, 0.4505937099],
                           [0.0259040371, 0.7827717662, -0.8086757660]]).T


def ink_signal(rgb, size):
    """how much each pixel is ink (0 paper .. 1 ink) → (signal, coloured). Darkness against the paper around it, unless
    the marks are coloured (their OKLab chroma stands well off the paper's): then darkness only where the colour is the
    ink's, so a blue ballpoint stands out from a grey photostat's grain, which lightness alone cannot tell from it (the
    colour says where the ink is; the lightness, sharper in a JPEG, gives its shape)"""
    rgb = np.asarray(rgb, np.float32)
    dL = darkness(rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32), size)
    lab = oklab(rgb)
    a, b = lab[..., 1], lab[..., 2]
    paper = dL < max(0.05, float(np.percentile(dL, 50)))
    ap, bp = (float(np.median(a[paper])), float(np.median(b[paper]))) if paper.sum() > 20 else (0.0, 0.0)
    dC = np.hypot(a - ap, b - bp)
    hi, mid = float(np.percentile(dC, 99.5)), float(np.percentile(dC, 50))
    if hi > 0.03 and hi > 3 * mid + 0.02:
        tint = np.clip(dC / hi, 0, 1)
        both = tint * dL
        return np.clip(both / max(float(np.percentile(both, 99.5)), 1e-3), 0, 1).astype(np.float32), True
    return dL.astype(np.float32), False


def threshold_of(d):
    """the ink's level in a darkness map: Otsu's split of what is not plain paper, kept within reason"""
    return max(0.18, min(0.6, otsu(d[d > 0.03]) if (d > 0.03).sum() > 50 else 0.35))


def this_line(ink, bx, h):
    """the marks of the line a box holds: those reaching into its middle band, or lying inside it (a neighbour line's
    descenders and ascenders, which only dip into the box, are not this line's)"""
    lab, n = ndi.label(ink, structure=np.ones((3, 3)))
    keep = np.zeros(n + 1, bool)
    bx0, by0, bx1, by1 = bx
    mid0, mid1 = by0 + 0.25 * h, by1 - 0.25 * h
    for k, sl in enumerate(ndi.find_objects(lab), 1):
        if sl is None:
            continue
        ry0, ry1, rx0, rx1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        inside = rx0 >= bx0 - 1 and rx1 <= bx1 + 1 and ry0 >= by0 - 1 and ry1 <= by1 + 1
        middle = ry1 > mid0 and ry0 < mid1 and rx1 > bx0 and rx0 < bx1
        keep[k] = inside or middle
    return keep[lab]


def pen_of(d, ink):
    """the pen's width: the ink's area, by its darkness (soft edges included), over its centre line's length"""
    sk = zhang_suen(ink)
    return float(d[ndi.binary_dilation(ink)].sum() / max(sk.sum(), 1))


GRAINY = 0.23   # the ink in more pieces than this share beyond the text's letter parts (1.3 pieces a part): grain


def pieces(ink, least):
    """how many marks of at least `least` px a mask holds"""
    lab, n = ndi.label(ink, structure=np.ones((3, 3)))
    if not n:
        return 0
    return int((ndi.sum(ink, lab, range(1, n + 1)) >= least).sum())


def drop_specks(ink, least):
    """marks smaller than `least` px are dirt, grain or toner, not writing"""
    lab, n = ndi.label(ink, structure=np.ones((3, 3)))
    if not n:
        return ink
    sizes = ndi.sum(ink, lab, range(1, n + 1))
    return ink & np.isin(lab, np.nonzero(sizes >= least)[0] + 1)


def disc(r):
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    return xx * xx + yy * yy <= r * r + 0.5


DOTTED = set('ij.,:;!?\'"’‘“”…·')     # characters whose dots a speck filter must keep


def zhang_suen(mask):
    """the 1-pixel skeleton of a binary mask (Zhang and Suen's thinning, both sub-steps vectorised)"""
    img = np.pad(mask.astype(np.uint8), 1)
    while True:
        changed = False
        for step in (0, 1):
            P = img
            p2, p3, p4, p5 = P[:-2, 1:-1], P[:-2, 2:], P[1:-1, 2:], P[2:, 2:]
            p6, p7, p8, p9 = P[2:, 1:-1], P[2:, :-2], P[1:-1, :-2], P[:-2, :-2]
            nb = [p2, p3, p4, p5, p6, p7, p8, p9, p2]
            Bn = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
            An = sum(((nb[k] == 0) & (nb[k + 1] == 1)).astype(np.uint8) for k in range(8))
            c1, c2 = (p2 * p4 * p6, p4 * p6 * p8) if step == 0 else (p2 * p4 * p8, p2 * p6 * p8)
            m = (P[1:-1, 1:-1] == 1) & (Bn >= 2) & (Bn <= 6) & (An == 1) & (c1 == 0) & (c2 == 0)
            if m.any():
                img[1:-1, 1:-1][m] = 0
                changed = True
        if not changed:
            return drop_corners(img[1:-1, 1:-1].astype(bool))


def drop_corners(skel):
    """thinning leaves the inside corner of every staircase step (a pixel whose only two neighbours are a horizontal and
    a vertical one that touch each other diagonally): drop them, so a line is one pixel after another"""
    sk = np.pad(skel, 1)
    P = sk.astype(np.uint8)
    Bn = sum(np.roll(np.roll(P, dr, 0), dc, 1) for dr in (-1, 0, 1) for dc in (-1, 0, 1)) - P
    for r, c in zip(*np.nonzero(sk & (Bn == 2))):
        # checked against the skeleton as it is now: two corners side by side would each lean on the other
        n, e, s, w = sk[r - 1, c], sk[r, c + 1], sk[r + 1, c], sk[r, c - 1]
        if sk[r - 1:r + 2, c - 1:c + 2].sum() == 3 and ((n and e) or (e and s) or (s and w) or (w and n)):
            sk[r, c] = False
    return sk[1:-1, 1:-1]


NB8 = [(-1, 0), (0, 1), (1, 0), (0, -1), (-1, 1), (1, 1), (1, -1), (-1, -1)]   # 4-neighbours first


def crossing_numbers(skel):
    """per skeleton pixel: its neighbour count and the number of separate branches around it"""
    P = np.pad(skel.astype(np.uint8), 1)
    nb = [P[:-2, 1:-1], P[:-2, 2:], P[1:-1, 2:], P[2:, 2:], P[2:, 1:-1], P[2:, :-2], P[1:-1, :-2], P[:-2, :-2]]
    Bn = sum(nb)
    An = sum(((nb[k] == 0) & (nb[(k + 1) % 8] == 1)).astype(np.uint8) for k in range(8))
    return Bn, An


def skeleton_graph(skel):
    """the skeleton as a graph: nodes (endpoints and junction clusters, each a list of pixels) and edges (pixel chains
    from node to node, both node pixels included; a ring with no node is one closed edge)"""
    H, W = skel.shape
    Bn, An = crossing_numbers(skel)
    junction = skel & (An >= 3)
    endpoint = skel & ((Bn == 1) | ((An == 1) & (Bn == 2)))
    lab, nj = ndi.label(junction, structure=np.ones((3, 3)))
    node_of = np.full(skel.shape, -1, np.int32)
    nodes = []
    for k in range(1, nj + 1):
        rr, cc = np.nonzero(lab == k)
        node_of[rr, cc] = len(nodes)
        nodes.append({'px': list(zip(rr.tolist(), cc.tolist())), 'kind': 'j'})
    for r, c in zip(*np.nonzero(endpoint)):
        if node_of[r, c] < 0:
            node_of[r, c] = len(nodes)
            nodes.append({'px': [(int(r), int(c))], 'kind': 'e'})
    seen = np.zeros(skel.shape, bool)
    edges = []

    def nbrs(r, c):
        for dr, dc in NB8:
            rr, cc = r + dr, c + dc
            if 0 <= rr < H and 0 <= cc < W and skel[rr, cc]:
                yield rr, cc

    def walk(start, first):
        """from a node pixel into its edge, to the node at the other end (back to the same node only round a real loop)"""
        chain, prev, cur, home = [start, first], start, first, node_of[start]
        while node_of[cur] < 0:
            seen[cur] = True
            back = set(chain[-3:])
            cands = [q for q in nbrs(*cur) if q not in back]
            nxt = next((q for q in cands if node_of[q] >= 0 and (node_of[q] != home or len(chain) >= 5)), None)
            if nxt is None:
                # onward: an unvisited pixel, the one that does not also touch the pixel we came from first
                free = [q for q in cands if node_of[q] < 0 and not seen[q]]
                free.sort(key=lambda q: max(abs(q[0] - prev[0]), abs(q[1] - prev[1])) <= 1)
                nxt = free[0] if free else None
            if nxt is None:
                return chain, -1
            chain.append(nxt)
            prev, cur = cur, nxt
        return chain, int(node_of[cur])

    used = set()
    for ni, nd in enumerate(nodes):
        for p in nd['px']:
            for q in nbrs(*p):
                if node_of[q] == ni:
                    continue
                if node_of[q] >= 0:   # two nodes touching: a one-step edge
                    key = (min(ni, node_of[q]), max(ni, node_of[q]))
                    if key not in used:
                        used.add(key)
                        edges.append({'px': [p, q], 'a': ni, 'b': int(node_of[q]), 'closed': False})
                    continue
                if seen[q]:
                    continue
                chain, end = walk(p, q)
                edges.append({'px': chain, 'a': ni, 'b': end, 'closed': False})
    # rings with no node at all
    for r, c in zip(*np.nonzero(skel & ~seen & (node_of < 0))):
        if seen[r, c]:
            continue
        chain, cur = [(int(r), int(c))], (int(r), int(c))
        seen[cur] = True
        while True:
            nxt = next((q for q in nbrs(*cur) if not seen[q] and node_of[q] < 0), None)
            if nxt is None:
                break
            seen[nxt] = True
            chain.append(nxt)
            cur = nxt
        if len(chain) > 2:
            a, b = chain[0], chain[-1]
            ring = max(abs(a[0] - b[0]), abs(a[1] - b[1])) <= 1
            if ring:
                chain.append(chain[0])
            edges.append({'px': chain, 'a': -1, 'b': -1, 'closed': ring})
    return nodes, edges


def prune(nodes, edges, spur):
    """drop short whiskers (an endpoint joined to a junction by less than `spur` px), twice"""
    for _ in range(2):
        deg = {}
        for e in edges:
            for n in (e['a'], e['b']):
                if n >= 0:
                    deg[n] = deg.get(n, 0) + 1
        keep = []
        for e in edges:
            a, b = e['a'], e['b']
            whisker = (a >= 0 and b >= 0 and len(e['px']) < spur
                       and ((nodes[a]['kind'] == 'e' and nodes[b]['kind'] == 'j' and deg.get(b, 0) >= 3)
                            or (nodes[b]['kind'] == 'e' and nodes[a]['kind'] == 'j' and deg.get(a, 0) >= 3)))
            if not whisker:
                keep.append(e)
        edges = keep
    return edges


# ---------------------------------------------------------------- slant
SLANTS = np.arange(-35, 50.01, 0.5)


def slant_scores(mask):
    """how upright the writing stands at each shear in SLANTS (see slant_of), as shares of its best"""
    ys, xs = np.nonzero(mask)
    if len(xs) < 20:
        return np.zeros(len(SLANTS))
    yref = ys.max()

    def score(a):
        x = np.round(xs - (yref - ys) * math.tan(math.radians(a))).astype(np.int64)
        x -= x.min()
        n = np.bincount(x, minlength=x.max() + 1)
        top = np.full(x.max() + 1, 1 << 30, np.int64)
        bot = np.full(x.max() + 1, -1, np.int64)
        np.minimum.at(top, x, ys)
        np.maximum.at(bot, x, ys)
        whole = (n > 0) & (bot - top + 1 == n)
        return float((n[whole].astype(np.float64) ** 2).sum())

    s = np.array([score(a) for a in SLANTS])
    return s / max(s.max(), 1e-9)


def slant_of(mask, lo=-35, hi=50):
    """the writing's slant in degrees (positive: leaning right): the shear that makes the most columns hold one unbroken
    run of ink, weighted by the run's length squared (Vinciarelli and Luettin's deslanting criterion)"""
    ys, xs = np.nonzero(mask)
    if len(xs) < 20:
        return 0.0
    yref = ys.max()

    def score(a):
        x = np.round(xs - (yref - ys) * math.tan(math.radians(a))).astype(np.int64)
        x -= x.min()
        n = np.bincount(x, minlength=x.max() + 1)
        top = np.full(x.max() + 1, 1 << 30, np.int64)
        bot = np.full(x.max() + 1, -1, np.int64)
        np.minimum.at(top, x, ys)
        np.maximum.at(bot, x, ys)
        whole = (n > 0) & (bot - top + 1 == n)
        return float((n[whole].astype(np.float64) ** 2).sum())

    best = max(range(lo, hi + 1, 2), key=score)
    fine = max(np.arange(best - 2, best + 2.01, 0.25), key=score)
    return float(fine)


# ---------------------------------------------------------------- geometry helpers
def smooth_chain(pts, sigma, closed=False):
    if len(pts) < 3 or sigma <= 0:
        return pts
    a = np.asarray(pts, np.float64)
    mode = 'wrap' if closed else 'nearest'
    out = np.stack([ndi.gaussian_filter1d(a[:, 0], sigma, mode=mode), ndi.gaussian_filter1d(a[:, 1], sigma, mode=mode)], 1)
    if not closed:
        out[0], out[-1] = a[0], a[-1]
    return out


def rdp(pts, eps):
    """Ramer–Douglas–Peucker: the fewest points within eps of the line (indices kept)"""
    pts = np.asarray(pts, np.float64)
    if len(pts) < 3:
        return list(range(len(pts)))
    keep = np.zeros(len(pts), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        a, b = pts[i], pts[j]
        d = b - a
        L = math.hypot(*d)
        seg = pts[i + 1:j] - a
        dist = np.abs(seg[:, 0] * d[1] - seg[:, 1] * d[0]) / L if L > 1e-9 else np.hypot(seg[:, 0], seg[:, 1])
        k = int(np.argmax(dist))
        if dist[k] > eps:
            keep[i + 1 + k] = True
            stack += [(i, i + 1 + k), (i + 1 + k, j)]
    return list(np.nonzero(keep)[0])


def chamfer(a, b):
    """mean symmetric nearest distance between two point sets"""
    if not len(a) or not len(b):
        return 1e9
    A, Bp = np.asarray(a), np.asarray(b)
    d = np.sqrt(((A[:, None, :] - Bp[None, :, :]) ** 2).sum(-1))
    return float((d.min(1).mean() + d.min(0).mean()) / 2)


def resample_pts(pts, step):
    pts = np.asarray(pts, np.float64)
    if len(pts) < 2:
        return pts
    seg = np.hypot(*(pts[1:] - pts[:-1]).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    if s[-1] < 1e-9:
        return pts[:1]
    t = np.arange(0, s[-1], step)
    return np.stack([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])], 1)


# ---------------------------------------------------------------- lines of writing
def parse_line(spec, need_text=True):
    m = re.match(r'^\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*(?::(.*))?$', spec, re.S)
    if not m or (need_text and m.group(5) is None):
        raise SystemExit(f'hand: a line is "x0,y0,x1,y1:text", got {spec!r}')
    return [float(m.group(k)) for k in range(1, 5)], (m.group(5) or '').strip()


class Line:
    """one line of writing cut out of the page: its ink at a scale where strokes are ≥ 5 px wide, its skeleton, slant"""

    def __init__(self, rgb, g, box, text=''):
        H, W = g.shape
        x0, y0, x1, y1 = box
        h = y1 - y0
        pad = max(2, int(0.15 * h))
        self.ox, self.oy = max(0, int(math.floor(x0)) - pad), max(0, int(math.floor(y0)) - pad)
        ex, ey = min(W, int(math.ceil(x1)) + pad), min(H, int(math.ceil(y1)) + pad)
        self.box, self.text = [float(v) for v in box], text
        self.rgb = rgb[self.oy:ey, self.ox:ex]
        d, self.coloured = ink_signal(self.rgb, 0.8 * h)
        self.dark0 = d
        bx = (x0 - self.ox, y0 - self.oy, x1 - self.ox, y1 - self.oy)
        # a first look: the line's marks at a plain threshold and their pen (area over centre-line length)
        t = threshold_of(d)
        ink0 = this_line(d > t, bx, h)
        w0 = pen_of(d, ink0)
        # grain: pencil, wax and rough toner break strokes, so the ink falls into many more pieces than the text has
        # letter parts, and smoothing by 0.45 of the pen (at least 1 % of the line's height) joins them again; clean ink
        # is a piece or so a letter and is left alone (a line read without its text: smoothing joins half its pieces)
        least = 0.5 * w0 * w0
        p0 = pieces(ink0, least)
        want = sum(1 for ch in text if not ch.isspace()) + sum(1 for ch in text if ch in 'ij?!;:"')
        ds = ndi.gaussian_filter(d, min(2.0, max(0.45 * w0, 0.01 * h)))
        ts = threshold_of(ds)
        inks = this_line(ds > ts, bx, h)
        joined = 1 - pieces(inks, least) / max(p0, 1)
        self.grain = float(max(0.0, 1 - want / p0)) if want and p0 else max(0.0, joined)
        if (self.grain > GRAINY and joined >= 0.25) if want else joined >= 0.5:
            # and the last narrow gaps closed (a pixel across)
            ink0, t = this_line(ndi.binary_closing(np.pad(inks, 2), structure=disc(1))[2:-2, 2:-2], bx, h), ts
        else:
            ds = d
        # specks are dirt, grain or toner, not writing (smaller ones only, where the text has dots to keep)
        w1 = pen_of(ds, ink0)
        dots = not text or any(ch in DOTTED for ch in text)
        ink0 = drop_specks(ink0, (0.3 if dots else 0.7) * w1 * w1)
        self.width0 = pen_of(ds, ink0)
        # a scale where strokes are at least 5 px wide
        self.f = int(min(4, max(1, math.ceil(5.0 / max(self.width0, 0.5)))))
        if self.f > 1:
            big = np.asarray(Image.fromarray((ds * 255).astype(np.uint8)).resize((d.shape[1] * self.f, d.shape[0] * self.f), Image.BICUBIC), np.float32) / 255
            keepbig = np.asarray(Image.fromarray(ink0.astype(np.uint8) * 255).resize(big.shape[::-1], Image.NEAREST)) > 0
            keepbig = ndi.binary_dilation(keepbig, iterations=self.f)
            self.ink = (big > t) & keepbig
            self.ink = ndi.binary_opening(self.ink, structure=np.ones((2, 2)))
        else:
            self.ink = ink0
        self.ink = self._fill_specks(self.ink, max(3, 0.3 * (self.width0 * self.f) ** 2))
        self.skel = zhang_suen(self.ink)
        self.edt = ndi.distance_transform_edt(self.ink)
        self.lab, _ = ndi.label(self.ink, structure=np.ones((3, 3)))
        sw = self.edt[self.skel]
        self.sw = float(np.median(2 * sw - 1)) if len(sw) else 1.0
        self.slant = slant_of(self.ink)
        self.tan = math.tan(math.radians(self.slant))
        self.yref = self.ink.shape[0] / 2

    @staticmethod
    def _fill_specks(ink, most=3):
        """pin-holes inside a stroke (a white speck in a felt-tip line, the paper showing through pencil) are ink, not a
        loop: holes of up to `most` px are filled"""
        holes = ndi.binary_fill_holes(ink) & ~ink
        lab, n = ndi.label(holes)
        if not n:
            return ink
        sizes = ndi.sum(holes, lab, range(1, n + 1))
        small = np.isin(lab, np.nonzero(sizes <= most)[0] + 1)
        return ink | small

    def set_slant(self, a):
        self.slant = float(a)
        self.tan = math.tan(math.radians(self.slant))

    def page(self, x, y):
        """crop pixel (scaled) → page px"""
        return self.ox + x / self.f, self.oy + y / self.f

    def upright(self, x, y):
        """deslanted x of a scaled crop point"""
        return x - (self.yref - y) * self.tan


def word_cuts(cols, words, xh):
    """where the words end: k − 1 of the gaps between inked columns, chosen together so the gaps are wide and each word
    as wide as its letters say (a tick or a loose dot between words opens a gap, but leaves a word too narrow);
    → (start, end) column runs, left to right, and (narrowest chosen, widest left) gap"""
    k = len(words)
    gaps, run = [], None
    for x, v in enumerate(cols):
        if not v and run is None:
            run = x
        elif v and run is not None:
            gaps.append((run, x))
            run = None
    inner = [g for g in gaps if g[0] > 0]
    if len(inner) < k - 1:
        return inner, (0, 0)
    inked = np.nonzero(cols)[0]
    x0, x1 = int(inked.min()), int(inked.max()) + 1
    want = [max(sum(prior_width(c) for c in w) * xh, 0.3 * xh) for w in words]
    G = len(inner)
    INF = 1e18
    # D[t][j]: words 0..t ended at gap j (word t's right edge is that gap's start)
    D = np.full((k, G + 1), INF)
    back = np.zeros((k, G + 1), np.int64)
    wcost_ = lambda a, b, t: 0.6 * math.log(max(b - a, 1.0) / want[t]) ** 2  # noqa: E731
    for j in range(G):
        D[0, j] = wcost_(x0, inner[j][0], 0) - (inner[j][1] - inner[j][0]) / xh
    for t in range(1, k - 1):
        for j in range(t, G):
            best, arg = INF, -1
            for i in range(t - 1, j):
                if D[t - 1, i] >= INF:
                    continue
                c = D[t - 1, i] + wcost_(inner[i][1], inner[j][0], t)
                if c < best:
                    best, arg = c, i
            if arg >= 0:
                D[t, j] = best - (inner[j][1] - inner[j][0]) / xh
                back[t, j] = arg
    if k == 1:
        return [], (0, max((g[1] - g[0] for g in inner), default=0))
    best, arg = INF, -1
    for i in range(k - 2, G):
        if D[k - 2, i] < INF:
            c = D[k - 2, i] + wcost_(inner[i][1], x1, k - 1)
            if c < best:
                best, arg = c, i
    picks = [arg]
    for t in range(k - 2, 0, -1):
        picks.append(int(back[t, picks[-1]]))
    chosen = [inner[i] for i in sorted(picks)]
    rest = [g for i, g in enumerate(inner) if i not in picks]
    margin = (min((g[1] - g[0] for g in chosen), default=0), max((g[1] - g[0] for g in rest), default=0))
    return chosen, margin


def letter_cuts(colcost, xa, xb, chars, unit, beta=3.0):
    """cut a word's columns xa..xb into len(chars) letters: each cut where the skeleton is thinnest near where the
    letters' rough widths say it should be (dynamic programming over all cuts at once)"""
    m = len(chars)
    if m <= 1:
        return []
    w = np.array([prior_width(c) for c in chars], np.float64)
    cum = np.cumsum(w)[:-1] / w.sum()
    span = xb - xa
    expect = xa + cum * span
    mean_w = span / m
    R = max(4, int(0.8 * mean_w))
    minw = [max(2, int(0.3 * wi / w.mean() * mean_w)) for wi in w]
    INF = 1e18
    cand = [np.arange(max(xa + 1, int(e) - R), min(xb, int(e) + R + 1)) for e in expect]
    cost = [colcost[c - xa] + beta * ((c - e) / max(mean_w, 1)) ** 2 for c, e in zip(cand, expect)]
    D = [cost[0].copy()]
    back = [None]
    for j in range(1, m - 1):
        cur = np.full(len(cand[j]), INF)
        bk = np.zeros(len(cand[j]), np.int64)
        prev, pc = D[-1], cand[j - 1]
        for i, c in enumerate(cand[j]):
            ok = pc <= c - minw[j]
            if ok.any():
                k = int(np.argmin(np.where(ok, prev, INF)))
                if prev[k] < INF:
                    cur[i] = prev[k] + cost[j][i]
                    bk[i] = k
        D.append(cur)
        back.append(bk)
    k = int(np.argmin(D[-1]))
    cuts = [int(cand[-1][k])]
    for j in range(m - 2, 0, -1):
        k = int(back[j][k])
        cuts.append(int(cand[j - 1][k]))
    return sorted(cuts)


def components(edges):
    """edges that touch (share a node) as groups: the marks a pen made without lifting"""
    parent = list(range(len(edges)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    first = {}
    for i, e in enumerate(edges):
        for n in (e['a'], e['b']):
            if n is None or n == -1:
                continue
            if n in first:
                parent[root(i)] = root(first[n])
            else:
                first[n] = i
    groups = {}
    for i in range(len(edges)):
        groups.setdefault(root(i), []).append(edges[i])
    out = []
    for es in groups.values():
        u = np.concatenate([e['u'] for e in es])
        y = np.concatenate([e['y'] for e in es])
        out.append({'edges': es, 'u0': float(u.min()), 'u1': float(u.max()), 'mid': float((u.min() + u.max()) / 2),
                    'len': int(len(u)), 'y0': float(y.min()), 'y1': float(y.max())})
    return out


def wcost(width, prior, xh):
    """how unlike a letter of this rough width (in x-heights) a run of ink `width` px wide is"""
    return math.log(max(width, 1.0) / max(prior * xh, 1.0)) ** 2


def segment_word(edges, chars, line, xh, zone):
    """a word's edges → one list of edges per letter, and which letters join their right neighbour. The word's marks
    (pen-down groups; a small one riding above a bigger one, as an i's dot or an accent does, merged into it) are matched
    to the letters in order: a letter can be one mark or several (a broken stroke, a loose cross-bar), one mark can hold
    several letters (joined writing: cut where its skeleton is thinnest near where those letters should end), and a speck
    can belong to none"""
    m = len(chars)
    comps = sorted(components(edges), key=lambda c: c['mid'])
    xline = zone[0]
    quotes = any(ch in '\'’‘"“”`' for ch in chars)
    big = [c for c in comps if c['len'] >= 0.9 * xh]
    for c in [c for c in comps if c['len'] < 0.9 * xh]:
        if quotes:
            continue
        # the mark right under it (an i's stem, a semicolon's comma), else the nearest big one beside it; a mark low in
        # the x-height rides only on a small one right under it (a colon's or a semicolon's lower half)
        under = [b for b in comps if b is not c and not b.get('gone') and b['y0'] > c['y1'] - 0.2 * xh
                 and min(c['u1'], b['u1']) - max(c['u0'], b['u0']) > -0.25 * xh]
        host = max(under, key=lambda b: min(c['u1'], b['u1']) - max(c['u0'], b['u0']), default=None)
        if c['y1'] > xline + 0.35 * xh and not (host is not None and host['len'] < 0.9 * xh):
            continue
        for b in big if host is None else []:
            near = b['u0'] - 0.4 * xh <= c['mid'] <= b['u1'] + 0.4 * xh
            if near and (host is None or abs(c['mid'] - b['mid']) < abs(c['mid'] - host['mid'])):
                host = b
        if host is not None:
            host['edges'] = host['edges'] + c['edges']
            host['u0'], host['u1'] = min(host['u0'], c['u0']), max(host['u1'], c['u1'])
            host['len'] += c['len']
            c['gone'] = True
    comps = [c for c in comps if not c.get('gone')]
    K = len(comps)
    sw = line.sw
    INF = 1e18
    D = np.full((K + 1, m + 1), INF)
    how = {}
    D[0, 0] = 0
    for k in range(K + 1):
        for j in range(m + 1):
            if D[k, j] >= INF:
                continue
            # a speck that belongs to no letter: only one the size of a dot (a bigger mark is part of some letter: half an S
            # in a heavy pen, an arm that came loose)
            if k < K and comps[k]['len'] <= max(1.5 * sw, 0.15 * xh) and D[k, j] + 1.2 < D[k + 1, j]:
                D[k + 1, j] = D[k, j] + 1.2
                how[(k + 1, j)] = ('skip', k, j, 1)
            # one letter from a marks (a ≥ 1)
            for a in range(1, min(4, K - k) + 1):
                if j + 1 > m:
                    break
                g = comps[k:k + a]
                width = max(c['u1'] for c in g) - min(c['u0'] for c in g) + sw
                cost = D[k, j] + wcost(width, prior_width(chars[j]), xh) + 0.8 * (a - 1)
                if cost < D[k + a, j + 1]:
                    D[k + a, j + 1] = cost
                    how[(k + a, j + 1)] = ('marks', k, j, a)
            # b ≥ 2 letters from one mark (joined)
            if k < K:
                c = comps[k]
                width = c['u1'] - c['u0'] + sw
                for b in range(2, min(8, m - j) + 1):
                    pw = sum(prior_width(ch) for ch in chars[j:j + b])
                    cost = D[k, j] + wcost(width, pw, xh) * 1.5 + 0.35 * (b - 1)
                    if cost < D[k + 1, j + b]:
                        D[k + 1, j + b] = cost
                        how[(k + 1, j + b)] = ('joined', k, j, b)
    by_letter = [[] for _ in chars]
    joined, cuts = set(), []
    if D[K, m] >= INF:
        return None
    k, j = K, m
    plan = []
    while (k, j) != (0, 0):
        step = how[(k, j)]
        plan.append(step)
        k, j = step[1], step[2]
    for kind, k, j, n in reversed(plan):
        if kind == 'skip':
            continue
        if kind == 'marks':
            for c in comps[k:k + n]:
                by_letter[j] += c['edges']
            continue
        c = comps[k]
        sub = chars[j:j + n]
        xa, xb = int(math.floor(c['u0'])), int(math.ceil(c['u1']))
        col = np.zeros(xb - xa + 1)
        for e in c['edges']:
            np.add.at(col, np.clip(np.floor(e['u']).astype(np.int64) - xa, 0, xb - xa), 1)
        cs = letter_cuts(col, xa, xb, sub, sw)
        cuts += cs
        work = list(c['edges'])
        for q, cut in enumerate(cs):
            cross = []
            for e in work:
                s = np.sign(e['u'] - (cut + 0.5))
                idx = np.nonzero(s[:-1] * s[1:] < 0)[0]
                cross += [(e, int(i)) for i in idx]
            if len(cross) == 1:
                e, i = cross[0]
                nn = len(e['u'])
                if min(i + 1, nn - i - 1) >= max(2, 0.15 * nn, 1.2 * sw):
                    tag = -1000 - len(cuts) * 10 - q
                    a = {**e, 'px': e['px'][:i + 2], 'x': e['x'][:i + 2], 'y': e['y'][:i + 2], 'u': e['u'][:i + 2], 'w': e['w'][:i + 2], 'b': tag}
                    b2 = {**e, 'px': e['px'][i:], 'x': e['x'][i:], 'y': e['y'][i:], 'u': e['u'][i:], 'w': e['w'][i:], 'a': tag}
                    work.remove(e)
                    work += [a, b2]
                    joined.add(j + q)
        lims = [-INF] + [cut + 0.5 for cut in cs] + [INF]
        for e in work:
            mu = float(np.median(e['u']))
            q = int(np.searchsorted(lims, mu)) - 1
            by_letter[j + min(max(q, 0), n - 1)].append(e)
    return by_letter, joined, cuts


def foreign(e, line):
    """a rule or an arrow line, not writing: a straight skeleton edge that runs on past the line's box, long or reaching
    the edge of what was cut out (the box holds all of the line's own ink, so what leaves it belongs to the drawing)"""
    x, y = e['x'], e['y']
    if len(x) < 4:
        return False
    f = line.f
    bx0, by0, bx1, by1 = ((line.box[0] - line.ox) * f, (line.box[1] - line.oy) * f, (line.box[2] - line.ox) * f, (line.box[3] - line.oy) * f)
    m = max(2.0, 0.06 * (by1 - by0))
    if not (x.min() < bx0 - m or x.max() > bx1 + m or y.min() < by0 - m or y.max() > by1 + m):
        return False
    dx, dy = x[-1] - x[0], y[-1] - y[0]
    chord = math.hypot(dx, dy)
    dev = np.abs((x - x[0]) * dy - (y - y[0]) * dx) / max(chord, 1e-9)
    if float(dev.max()) >= max(1.5 * f, 0.04 * chord):
        return False   # not straight
    # long and leaving the box, or reaching the rim of the cut-out (thinning stops half a pen short of it) mostly outside
    # the box: a stub of a line that goes on beyond what was cut out
    Hs, Ws = line.ink.shape
    rim = 1.5 * f + line.sw
    at_rim = x.min() < rim or y.min() < rim or x.max() > Ws - rim or y.max() > Hs - rim
    out = float(np.mean((x < bx0) | (x > bx1) | (y < by0) | (y > by1)))
    return chord >= 0.6 * (by1 - by0) or (at_rim and out >= 0.5 and chord >= 1.5 * line.sw)


def capture_line(line, text, keep_debug=True):
    """one line → its words (page boxes) and letter instances (in the line's scaled, upright frame)"""
    words = text.split()
    nodes, edges = skeleton_graph(line.skel)
    edges = prune(nodes, edges, spur=max(3, 1.2 * line.sw))
    # every edge's points: scaled crop (x, y), upright x, width there
    for e in edges:
        rc = np.asarray(e['px'], np.float64)
        e['x'], e['y'] = rc[:, 1] + 0.5, rc[:, 0] + 0.5
        e['u'] = line.upright(e['x'], e['y'])
        e['w'] = np.array([2 * line.edt[r, c] - 1 for r, c in e['px']], np.float64)
    edges = [e for e in edges if not foreign(e, line)]
    allu = np.concatenate([e['u'] for e in edges]) if edges else np.zeros(0)
    if not len(allu):
        raise SystemExit(f'hand: no ink in the line box {line.box}')
    # the x-height: the band of rows the ink fills most
    rows = line.ink.sum(1).astype(np.float64)
    core = rows >= 0.4 * np.percentile(rows[rows > 0], 95) if (rows > 0).any() else rows > 0
    runs, run = [], None
    for y, v in enumerate(core):
        if v and run is None:
            run = y
        elif not v and run is not None:
            runs.append((run, y))
            run = None
    if run is not None:
        runs.append((run, len(core)))
    zone = max(runs, key=lambda r: r[1] - r[0]) if runs else (0, 10)   # the x-height band: its top row and bottom
    xh = float(zone[1] - zone[0])
    # words: inked upright columns, cut at gaps wide enough that each word is as wide as its letters
    u0 = int(math.floor(allu.min())) - 1
    ncol = int(math.ceil(allu.max())) - u0 + 2
    cols = np.zeros(ncol, np.int64)
    inkys, inkxs = np.nonzero(line.ink)
    iu = np.floor(line.upright(inkxs + 0.5, inkys + 0.5)).astype(np.int64) - u0
    iu = iu[(iu >= 0) & (iu < ncol)]
    np.add.at(cols, iu, 1)
    gaps, margin = word_cuts(cols > 0, words, xh)
    if len(gaps) < len(words) - 1:
        raise SystemExit(f'hand: the line "{text}" has {len(words)} words but its ink has only {len(gaps) + 1} groups; check the box and the text')
    bounds = [u0] + [u0 + (a + b) / 2 for a, b in gaps] + [u0 + ncol]
    # the skeleton's columns, for cutting letters where nothing better is known
    skc = np.zeros(ncol, np.float64)
    for e in edges:
        np.add.at(skc, np.clip(np.floor(e['u']).astype(np.int64) - u0, 0, ncol - 1), 1)
    out_words, letters = [], []
    for wi, word in enumerate(words):
        lo, hi = bounds[wi], bounds[wi + 1]
        inw = [e for e in edges if lo <= np.median(e['u']) < hi]
        if not inw:
            continue
        us = np.concatenate([e['u'] for e in inw])
        xa, xb = int(math.floor(us.min())), int(math.ceil(us.max()))
        chars = list(word)
        seg = segment_word(inw, chars, line, xh, zone)
        if seg is not None:
            by_letter, joined, cuts = seg
        else:
            # marks that no letter order explains: cut the word's columns instead
            cuts = letter_cuts(skc[xa - u0:xb - u0 + 1], xa, xb, chars, line.sw)
            lim = [xa - 1] + [c + 0.5 for c in cuts] + [xb + 1]
            by_letter, joined = [[] for _ in chars], set()
            for e in inw:
                k = int(np.searchsorted(lim, float(np.median(e['u'])))) - 1
                by_letter[min(max(k, 0), len(chars) - 1)].append(e)
        # each letter's upright extent (for the sheet; an empty letter sits where the last one ended)
        lims = []
        for k in range(len(chars)):
            es = by_letter[k]
            if es:
                lims.append((float(min(e['u'].min() for e in es)), float(max(e['u'].max() for e in es))))
            else:
                at = lims[-1][1] if lims else float(xa)
                lims.append((at, at))
        # the word's ink box on the page: the ink marks its centre lines run through
        ids = {int(line.lab[r, c]) for e in inw for r, c in e['px']} - {0}
        wy, wx = np.nonzero(np.isin(line.lab, list(ids)))
        bx0, by0 = line.page(wx.min(), wy.min())
        bx1, by1 = line.page(wx.max() + 1, wy.max() + 1)
        out_words.append({'text': word, 'box': [round(float(v), 2) for v in (bx0, by0, bx1, by1)], 'letters': [], 'cuts': cuts, 'joined': sorted(joined)})
        for k, ch in enumerate(chars):
            es = by_letter[k]
            letters.append({'ch': ch, 'word': wi, 'edges': es, 'lo': lims[k][0], 'hi': lims[k][1], 'joined_right': k in joined, 'joined_left': (k - 1) in joined})
            out_words[-1]['letters'].append(len(letters) - 1)
    return out_words, letters, nodes, margin, xh


def letter_strokes(edges, sw, nodes):
    """a letter's edges → strokes: at each node, the edge ends that run on most nearly straight are joined (good
    continuation), the rest end there"""
    ends = {}
    for ei, e in enumerate(edges):
        for side, nid in ((0, e['a']), (1, e['b'])):
            if nid is not None and nid != -1:
                ends.setdefault(nid, []).append((ei, side))

    def out_dir(e, side):
        x, y = (e['x'], e['y']) if side == 0 else (e['x'][::-1], e['y'][::-1])
        d = np.hypot(x - x[0], y - y[0])
        k = int(np.searchsorted(d, max(2.0, 1.2 * sw)))
        k = min(max(k, 1), len(x) - 1)
        v = np.array([x[k] - x[0], y[k] - y[0]])
        n = np.hypot(*v)
        return v / n if n > 1e-9 else np.array([0.0, 0.0])

    partner = {}
    for nid, lst in ends.items():
        if len(lst) < 2:
            continue
        dirs = {t: out_dir(edges[t[0]], t[1]) for t in lst}
        pairs = []
        for i in range(len(lst)):
            for j in range(i + 1, len(lst)):
                a, b = lst[i], lst[j]
                if a[0] == b[0] and len(lst) > 2:
                    continue
                cosang = float(np.dot(dirs[a], dirs[b]))
                pairs.append((1 + cosang, a, b))   # 0 when they leave in opposite directions (straight through)
        pairs.sort(key=lambda p: p[0])
        for dev, a, b in pairs:
            if dev > 1 - math.cos(math.radians(180 - 75)):
                break
            if a in partner or b in partner:
                continue
            partner[a], partner[b] = b, a
    used, strokes = set(), []

    def follow(ei, side):
        """walk from edge ei entering at `side` until a free end; → list of (x, y, w) arrays"""
        parts = []
        while ei not in used:
            used.add(ei)
            e = edges[ei]
            seg = np.stack([e['x'], e['y'], e['w']], 1)
            parts.append(seg if side == 0 else seg[::-1])
            other = (ei, 1 - side)
            if other not in partner:
                break
            ei, side = partner[other]
        return parts

    order = sorted(range(len(edges)), key=lambda i: float(min(edges[i]['u'])))
    for ei in order:   # strokes starting at a free end, leftmost first
        if ei in used:
            continue
        for side in (0, 1):
            if (ei, side) not in partner:
                parts = follow(ei, side)
                if parts:
                    strokes.append((np.concatenate([p if k == 0 else p[1:] for k, p in enumerate(parts)]), False))
                break
    for ei in order:   # what is left runs in rings
        if ei not in used:
            parts = follow(ei, 0)
            if parts:
                strokes.append((np.concatenate([p if k == 0 else p[1:] for k, p in enumerate(parts)]), True))
    return strokes


def normalise(letter, line, base_y, cap_px, sw_med):
    """a letter instance → upright strokes on the cap grid (cap line 0, baseline 10; ink from x 0 to w), x, y, p"""
    strokes = letter_strokes(letter['edges'], line.sw, None)
    k = 10.0 / cap_px
    out, xs = [], []
    for si, (pts, closed) in enumerate(strokes):
        u = line.upright(pts[:, 0], pts[:, 1])
        q = np.stack([u, pts[:, 1], pts[:, 2]], 1)
        length = float(np.hypot(*(q[1:, :2] - q[:-1, :2]).T).sum()) if len(q) > 1 else 0.0
        if length < (0.5 if letter['ch'] in ',;\'’‘' else 1.2) * line.sw:   # a comma's short tail stays a tail
            # a short piece touching the rest of the letter is a spur of the skeleton at a junction, not a mark
            near = min((float(np.min(np.hypot(*(o[:, None, :2] - pts[None, :, :2]).transpose(2, 0, 1)))) for j, (o, _) in enumerate(strokes) if j != si), default=1e9)
            if near < 1.5 * line.sw:
                continue
            # a dot: the pen pressed once
            c = q[:, :2].mean(0)
            size = max(float(q[:, 2].max()), line.sw) / sw_med
            out.append(('dot', np.array([[c[0], c[1], size]])))
            xs.append(c[0])
            continue
        sm = smooth_chain(q[:, :2], max(1.0, 0.5 * line.sw), closed)
        wsm = ndi.gaussian_filter1d(q[:, 2], max(1.0, line.sw), mode='wrap' if closed else 'nearest')
        keep = rdp(sm, 0.22 * line.f)
        pts2 = np.concatenate([sm[keep], (np.maximum(wsm[keep], 1) / sw_med)[:, None]], 1)
        if closed and np.hypot(*(pts2[0, :2] - pts2[-1, :2])) > 1e-6:
            pts2 = np.concatenate([pts2, pts2[:1]])
        out.append(('line', pts2))
        xs += list(pts2[:, 0])
    if not out:
        return None
    x0 = min(xs)
    res = []
    for kind, a in out:
        X = (a[:, 0] - x0) * k
        Y = 10 - (base_y - a[:, 1]) * k
        P = np.clip(a[:, 2], 0.2, 3)
        res.append([round(float(v), 2) for t in zip(X, Y, P) for v in t])
    w = (max(xs) - x0) * k
    return {'w': round(float(w), 2), 's': res}


def inst_points(inst, step):
    """a captured instance as points every `step` units along each of its strokes"""
    out = []
    for st in inst['s']:
        a = np.array(st, np.float64).reshape(-1, 3)[:, :2]
        out.append(a if len(a) == 1 else resample_pts(a, step))
    return np.concatenate(out) if out else np.zeros((0, 2))


def box_cap(L, xr, dr):
    """a line's cap height from its ink box: the ink spans from the cap or ascender line (the x-height line, xr of the
    cap, when the text has neither) down to the baseline, or to the descender line (dr below it) when it has descenders"""
    tbs = [lt['tb'] for lt in L['letters'] if lt.get('tb')]
    if not tbs:
        return None
    chars = set(L['line'].text)
    hi = 1.0 if chars & (CAPS | (ASC - {'t'})) else xr
    lo = dr if chars & DESC else 0.0
    return (max(b for _, b in tbs) - min(t for t, _ in tbs)) / L['line'].f / (hi + lo)


def edt_pen(line):
    """the pen's width from the distance to the stroke's edge along its centre line (true for a heavy pen, whose area over
    centre-line length runs short where blobs and spurs lengthen the skeleton)"""
    v = line.edt[line.skel]
    return float((2 * np.median(v) - 1) / line.f) if len(v) else 0.0


def top_bottom(letter, line):
    ys = np.concatenate([e['y'] for e in letter['edges']]) if letter['edges'] else None
    if ys is None:
        return None
    return float(ys.min()) - line.sw / 2, float(ys.max()) + line.sw / 2


def capture(ref, specs, name='hand', keep=4, base='hand', sheet=None):
    rgb, g = B.load(ref)
    # one slant for the passage (every line's evidence pooled by its ink); a line may lean up to 1.5° its own way
    lns = [Line(rgb, g, box, text) for box, text in specs]
    pooled = sum(slant_scores(ln.ink) * float(ln.ink.sum()) for ln in lns)
    passage = float(SLANTS[int(np.argmax(pooled))])
    lines = []
    for ln in lns:
        ln.set_slant(passage + 0.5 * max(-3.0, min(3.0, ln.slant - passage)))
        words, letters, nodes, margin, xh = capture_line(ln, ln.text)
        lines.append({'line': ln, 'words': words, 'letters': letters, 'margin': margin, 'xh': xh})
    # pass 1: each line's baseline, a straight line through the bottoms of its letters that sit on it (fitted again
    # without those more than a third of an x-height off), then heights of each class of letter over it, in page px
    for L in lines:
        ln = L['line']
        pts = []
        for lt in L['letters']:
            lt['tb'] = top_bottom(lt, ln)
            if lt['tb'] and (lt['ch'] in XH or lt['ch'] in ASC or (lt['ch'] in CAPS and lt['ch'] not in 'JQ')):
                pts.append(((lt['lo'] + lt['hi']) / 2, lt['tb'][1]))
        pts = np.array(pts) if pts else np.zeros((0, 2))
        fit = (0.0, float(np.median(pts[:, 1])) if len(pts) else ln.ink.shape[0] * 0.75)
        for _ in range(3):
            if len(pts) < 3:
                break
            b, a = np.polyfit(pts[:, 0], pts[:, 1], 1)
            fit = (float(b), float(a))
            res = np.abs(pts[:, 1] - (a + b * pts[:, 0]))
            ok = res < max(0.35 * L['xh'], 1.5 * np.median(res) + 1)
            if ok.all() or ok.sum() < 3:
                break
            pts = pts[ok]
        L['base_fit'] = fit
        for wd in L['words']:
            lts = [L['letters'][li] for li in wd['letters']]
            mid = float(np.mean([(lt['lo'] + lt['hi']) / 2 for lt in lts])) if lts else 0.0
            wd['base_scaled'] = fit[1] + fit[0] * mid
    H = {'x': [], 'a': [], 'c': [], 'd': []}
    for L in lines:
        for wd in L['words']:
            for li in wd['letters']:
                lt = L['letters'][li]
                if not lt['tb']:
                    continue
                top, bot = lt['tb']
                h, dn = wd['base_scaled'] - top, bot - wd['base_scaled']
                f = L['line'].f
                if lt['ch'] in XH:
                    H['x'].append(h / f)
                elif lt['ch'] in ASC - {'t'}:
                    H['a'].append(h / f)
                elif lt['ch'] in CAPS:
                    H['c'].append(h / f)
                if lt['ch'] in DESC:
                    H['d'].append(dn / f)
    # a class's median only from three letters or more (one or two misread letters would set the whole hand's size);
    # without them the usual proportions stand in, and without any, the lines' own ink boxes
    med = {k: (float(np.median(v)) if len(v) >= 3 else None) for k, v in H.items()}
    usual = [c for c in (box_cap(L, 0.55, 0.4) for L in lines) if c]
    C = med['c'] or med['a'] or (med['x'] / 0.55 if med['x'] else None) or (float(np.median(usual)) if usual else 10.0)
    A = med['a'] or C
    X = med['x'] or 0.55 * C
    Dn = med['d'] or 0.4 * C
    boxed = [box_cap(L, X / C, Dn / C) for L in lines]
    # pass 2: each line's own cap height (its letters against the page-wide proportions; its ink box when it has fewer
    # than three letters to go by), then the letters on the grid
    sw_px = float(np.median([max(L['line'].width0, edt_pen(L['line'])) for L in lines]))   # the pen, page px
    inst, gaps, spaces, bases, caps, jitter_b, jitter_s = {}, [], [], [], [], [], []
    pairs = joins = 0
    for L, cb in zip(lines, boxed):
        ln = L['line']
        est = []
        for lt in L['letters']:
            if not lt['tb']:
                continue
            wd = L['words'][lt['word']]
            h = (wd['base_scaled'] - lt['tb'][0]) / ln.f
            if lt['ch'] in XH:
                est.append(h * C / X)
            elif lt['ch'] in ASC - {'t'}:
                est.append(h * C / A)
            elif lt['ch'] in CAPS:
                est.append(h)
        cap = float(np.median(est)) if len(est) >= 3 else (cb or C)
        L['cap'] = cap
        caps.append(cap)
        cap_s = cap * ln.f
        sw_med = float(np.median(ln.edt[ln.skel] * 2 - 1)) if ln.skel.any() else ln.sw
        prev_right = None
        for wi, wd in enumerate(L['words']):
            ext = []
            for li in wd['letters']:
                lt = L['letters'][li]
                if not lt['edges']:
                    continue
                n = normalise(lt, ln, wd['base_scaled'], cap_s, sw_med)
                if not n:
                    continue
                us = np.concatenate([e['u'] for e in lt['edges']])
                ext.append((float(us.min()), float(us.max())))
                inst.setdefault(lt['ch'], []).append(n)
                if lt['ch'] in XH and lt['tb']:
                    jitter_b.append((lt['tb'][1] - wd['base_scaled']) / cap_s)
                    jitter_s.append((wd['base_scaled'] - lt['tb'][0]) / cap_s)
            for (a0, a1), (b0, b1) in zip(ext, ext[1:]):
                gaps.append((b0 - a1) * 10 / cap_s)
            if ext and prev_right is not None:
                spaces.append((ext[0][0] - prev_right) * 10 / cap_s)
            if ext:
                prev_right = ext[-1][1]
            pairs += max(0, len(wd['letters']) - 1)
            joins += len(wd['joined'])
            # the word on the page: its baseline in page px
            wd['baseline'] = round(float(ln.oy + wd['base_scaled'] / ln.f), 2)
        bases.append(float(np.median([wd['baseline'] for wd in L['words']])))
    # each letter: the instances that sit where that letter sits (its bottom on the baseline unless it descends, its top
    # with the others of its kind) and agree with each other (the medoid first)
    xu, au, du, ru = 10 * X / C, 10 * A / C, 10 * Dn / C, 10 * sw_px / C / 2
    letters_out, counts = {}, {}
    for ch, lst in inst.items():
        counts[ch] = len(lst)
        ys = [np.concatenate([np.array(s).reshape(-1, 3)[:, 1] for s in i['s']]) for i in lst]
        tops, bots = np.array([y.min() for y in ys]), np.array([y.max() for y in ys])
        want_bot = 10 + du - ru if ch in DESC else 10 - ru
        want_top = 10 - xu + ru if ch in XH else 10 - au + ru if ch in ASC else None
        if len(lst) >= 3:
            want_bot, want_top = float(np.median(bots)), float(np.median(tops))
        tol_y = max(0.4 * xu, 0.6)
        ok = [i for i in range(len(lst)) if ch in PUNCT or (abs(bots[i] - want_bot) <= tol_y and (want_top is None or abs(tops[i] - want_top) <= 1.4 * tol_y))]
        if len(lst) >= 3:
            # and about as wide as the others (one that took in a piece of a neighbour or of a line is not)
            mw = float(np.median([i['w'] for i in lst]))
            ok = [i for i in ok if abs(lst[i]['w'] - mw) <= 0.45 * max(mw, 1.0)]
        lst = [lst[i] for i in ok] or lst
        if len(lst) > 2:
            P = [inst_points(i, 0.3) for i in lst]
            D = np.array([[chamfer(a, b) + 0.3 * abs(lst[i]['w'] - lst[j]['w']) for j, b in enumerate(P)] for i, a in enumerate(P)])
            m = int(np.argmin(D.sum(1)))
            dm = D[m]
            tol = max(1.5 * float(np.median(dm[dm > 0])) if (dm > 0).any() else 0, 0.9)
            order = [i for i in np.argsort(dm) if dm[i] <= tol][:keep]
            letters_out[ch] = [lst[i] for i in order]
        else:
            letters_out[ch] = lst[:keep]
    line_h = [(b2 - b1) / ((c1 + c2) / 2) for (b1, c1), (b2, c2) in zip(zip(bases, caps), list(zip(bases, caps))[1:])]
    ink_rgb, paper_rgb = [], []
    for L in lines:
        d, rgbc = L['line'].dark0, L['line'].rgb
        if (d > 0.7).any():
            ink_rgb.append(np.median(rgbc[d > 0.7], 0))
        paper_rgb.append(np.median(rgbc[d < 0.03], 0))
    hexc = lambda v: '#%02x%02x%02x' % tuple(int(round(float(c) * 255)) for c in v)  # noqa: E731
    hand = {
        'hand': 1, 'name': name, 'base': base,
        'from': {'ref': str(ref), 'lines': [{'box': L['line'].box, 'text': L['line'].text, 'cap': round(L['cap'], 2), 'slant': round(L['line'].slant, 2),
                                             'words': [{'text': wd['text'], 'box': wd['box'], 'baseline': wd['baseline']} for wd in L['words']]} for L in lines]},
        'metrics': {'xHeight': round(X / C, 3), 'ascender': round(A / C, 3), 'descender': round(Dn / C, 3),
                    'slant': round(passage, 2),
                    'gap': round(float(np.median(gaps)) / 10, 3) if gaps else 0.15, 'space': round(float(np.median(spaces)) / 10, 3) if spaces else 0.6,
                    'lineHeight': round(float(np.median(line_h)), 3) if line_h else None, 'stretch': 1},
        'pen': {'width': round(sw_px / C, 4), 'px': round(sw_px, 2), 'ink': hexc(np.median(ink_rgb, 0)) if ink_rgb else '#141414', 'paper': hexc(np.median(paper_rgb, 0)),
                # the share of the line's marks that are grain, not letters: over GRAINY (0.23) it is pencil, wax or toner.
                # Recorded for the piece; nothing renders it yet (the paper's `dry` only thins ink below full coverage, so a
                # grainy piece would also draw its strokes lighter: untested)
                'grain': round(float(np.median([L['line'].grain for L in lines])), 3)},
        # the writer's own scatter, halved: each captured instance already sits where that writer put it
        'jitter': {'baseline': round(0.5 * float(np.std(jitter_b)) * math.sqrt(3), 4) if len(jitter_b) > 3 else 0.01,
                   'size': round(0.5 * float(np.std(jitter_s) / max(np.mean(jitter_s), 1e-6)) * math.sqrt(3), 4) if len(jitter_s) > 3 else 0.02,
                   'spacing': round(0.5 * float(np.std(gaps)) * math.sqrt(3) / 10, 4) if len(gaps) > 3 else 0.02,
                   'rotate': 1, 'slant': 1.5, 'wobble': 0, 'weight': 0.05},
        'joins': round(joins / pairs, 3) if pairs else 0,
        'letters': {ch: letters_out[ch] for ch in sorted(letters_out)},
        'counts': {ch: counts[ch] for ch in sorted(counts)},
    }
    if hand['metrics']['lineHeight'] is None:
        del hand['metrics']['lineHeight']
    if sheet:
        capture_sheet(lines, hand, sheet)
    return hand, lines


# ---------------------------------------------------------------- sheets
PALETTE = [(220, 50, 47), (38, 139, 210), (133, 153, 0), (211, 54, 130), (42, 161, 152), (203, 75, 22), (108, 113, 196), (181, 137, 0)]


def capture_sheet(lines, hand, out):
    """each line with its letters coloured and its cuts drawn, then every captured letter's kept instances"""
    rows = []
    for L in lines:
        ln = L['line']
        base = (np.stack([1 - 0.55 * ln.ink] * 3, -1) * 255).astype(np.uint8)
        im = Image.fromarray(base)
        dr = ImageDraw.Draw(im)
        for k, lt in enumerate(L['letters']):
            col = PALETTE[k % len(PALETTE)]
            for e in lt['edges']:
                for r, c in e['px']:
                    im.putpixel((c, r), col)
        H = ln.ink.shape[0]
        for wd in L['words']:
            lts = [L['letters'][li] for li in wd['letters']]
            for a, b in zip(lts, lts[1:]):
                # between two letters, upright, back on the slanted page (x = u + (yref - y) tan): red where the pen
                # joined them, blue where it lifted
                c = (a['hi'] + b['lo']) / 2
                xa, xb = c + (ln.yref - 0) * ln.tan, c + (ln.yref - H) * ln.tan
                dr.line([(xa, 0), (xb, H)], fill=(255, 0, 0) if a['joined_right'] else (120, 160, 255), width=1)
        scale = max(1, int(round(120 / max(H, 1))))
        if scale > 1:
            im = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
        lab = ImageDraw.Draw(im)
        for wd in L['words']:
            for li in wd['letters']:
                lt = L['letters'][li]
                cx = ((lt['lo'] + lt['hi']) / 2 + ln.yref * ln.tan) * scale   # the letter's upright middle, at the top
                lab.text((max(0, cx - 3), 2), lt['ch'], fill=(0, 0, 0))
        rows.append(im)
    # the captured letters: each kept instance at 48 px cap height
    cell, chars = 48, list(hand['letters'].items())
    ncol = 12
    spec = Image.new('RGB', (ncol * cell * 2, (len(chars) // ncol + 1) * (cell * 2)), (255, 255, 255))
    sd = ImageDraw.Draw(spec)
    for i, (ch, lst) in enumerate(chars):
        ox, oy = (i % ncol) * cell * 2, (i // ncol) * cell * 2
        sd.text((ox + 2, oy + 2), f'{ch} {hand["counts"][ch]}', fill=(160, 0, 0))
        for k, inst in enumerate(lst[:4]):
            k0 = 0.45 * cell / 10
            dx, dy = ox + 6 + (k % 2) * cell, oy + 14 + (k // 2) * cell * 0.95
            for st in inst['s']:
                a = np.array(st).reshape(-1, 3)
                pts = [(dx + x * k0, dy + y * k0) for x, y, _ in a]
                if len(pts) == 1:
                    x, y = pts[0]
                    sd.ellipse((x - 1.5, y - 1.5, x + 1.5, y + 1.5), fill=(0, 0, 0))
                else:
                    sd.line(pts, fill=(0, 0, 0), width=2)
    W = max([r.width for r in rows] + [spec.width])
    Ht = sum(r.height + 6 for r in rows) + spec.height
    sheet = Image.new('RGB', (W, Ht), (240, 240, 240))
    y = 0
    for r in rows:
        sheet.paste(r, (0, y))
        y += r.height + 6
    sheet.paste(spec, (0, y))
    sheet.save(out)


# ---------------------------------------------------------------- find
def find(ref, region=None, sheet=None):
    """candidate lines of writing: marks of letter size grouped along shared bands"""
    rgb, g = B.load(ref)
    Hh, Ww = g.shape
    d, _ = ink_signal(rgb, max(15, min(Hh, Ww) // 20))
    if region:
        x0, y0, x1, y1 = [int(v) for v in region]
        m = np.zeros(d.shape, bool)
        m[y0:y1, x0:x1] = True
        d = np.where(m, d, 0)
    ink = d > max(0.2, threshold_of(d))
    # grainy strokes (pencil, wax) fall apart into specks at a plain threshold: where smoothing joins half the marks,
    # find lines in the smoothed ink
    pen = pen_of(d, ink)
    ds = ndi.gaussian_filter(d, min(2.0, max(0.8, 0.45 * pen)))
    inks = ds > max(0.2, threshold_of(ds))
    least = max(4.0, 0.5 * pen * pen)
    if pieces(inks, least) <= 0.5 * pieces(ink, least):
        ink = inks
    lab, n = ndi.label(ink, structure=np.ones((3, 3)))
    comps = []
    for k, sl in enumerate(ndi.find_objects(lab), 1):
        if sl is None:
            continue
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        area = int((lab[sl] == k).sum())
        if h < 4 or h > 0.35 * Hh or w > 0.5 * Ww or area < 6:   # specks, and frames or pictures
            continue
        if area > 0.6 * h * w and h > 8:   # solid blobs are not strokes
            continue
        comps.append({'y0': sl[0].start, 'y1': sl[0].stop, 'x0': sl[1].start, 'x1': sl[1].stop, 'h': h, 'w': w})
    if not comps:
        return []
    hs = np.array([c['h'] for c in comps])
    parent = list(range(len(comps)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    order = sorted(range(len(comps)), key=lambda i: comps[i]['x0'])
    for ii, i in enumerate(order):
        a = comps[i]
        for j in order[ii + 1:]:
            b = comps[j]
            if b['x0'] - a['x1'] > 2.5 * max(a['h'], b['h']):
                break
            ov = min(a['y1'], b['y1']) - max(a['y0'], b['y0'])
            if ov > 0.4 * min(a['h'], b['h']) and max(a['h'], b['h']) < 3.5 * min(a['h'], b['h']):
                parent[root(i)] = root(j)
    groups = {}
    for i in range(len(comps)):
        groups.setdefault(root(i), []).append(comps[i])
    # lines written close together chain into one group through their ascenders and descenders: split a group taller
    # than two lines wherever its marks' middles jump by more than half a mark's height
    split = []
    for grp in groups.values():
        mh = float(np.median([c['h'] for c in grp]))
        if max(c['y1'] for c in grp) - min(c['y0'] for c in grp) <= 2.3 * mh:
            split.append(grp)
            continue
        grp = sorted(grp, key=lambda c: (c['y0'] + c['y1']) / 2)
        cur = [grp[0]]
        for a, b in zip(grp, grp[1:]):
            if (b['y0'] + b['y1']) / 2 - (a['y0'] + a['y1']) / 2 > 0.5 * mh:
                split.append(cur)
                cur = []
            cur.append(b)
        split.append(cur)
    out = []
    for grp in split:
        if len(grp) < 3:
            continue
        x0, y0 = min(c['x0'] for c in grp), min(c['y0'] for c in grp)
        x1, y1 = max(c['x1'] for c in grp), max(c['y1'] for c in grp)
        mh = float(np.median([c['h'] for c in grp]))
        if x1 - x0 < 3 * mh:
            continue
        box = [x0, y0, x1, y1]
        sub = ink[y0:y1, x0:x1]
        sk = zhang_suen(sub)
        out.append({'box': box, 'marks': len(grp), 'size': round(mh, 1), 'slant': round(slant_of(sub), 1),
                    'pen': round(float(sub.sum() / max(sk.sum(), 1)), 2),
                    'joined': round(float(np.mean([c['w'] / c['h'] for c in grp])), 2)})
    out.sort(key=lambda r: (r['box'][1], r['box'][0]))
    for i, r in enumerate(out, 1):
        r['n'] = i
    if sheet:
        im = Image.fromarray((rgb * 255).astype(np.uint8)).convert('RGB')
        dr = ImageDraw.Draw(im)
        for r in out:
            x0, y0, x1, y1 = r['box']
            dr.rectangle((x0 - 1, y0 - 1, x1 + 1, y1 + 1), outline=(230, 0, 0), width=2)
            dr.text((x0, max(0, y0 - 12)), str(r['n']), fill=(230, 0, 0))
        im.save(sheet)
    return out


# ---------------------------------------------------------------- score
def score(ref, paths, specs, pen=None, sheet=None):
    """written centre lines against the picture's, in each box: recall (the picture's centre line the written one passes
    near), precision (the written line on the picture's), within half a stroke plus 5 % of the cap height (a line's
    text may give its cap height in px; else it is guessed from the x-height), at least a pixel"""
    rgb, g = B.load(ref)
    res = []
    rows = []
    tagged = any(isinstance(p, dict) and 'line' in p for p in paths)
    for li, (box, capt) in enumerate(specs):
        # "cap" or "cap|text": the line's text lets its ink be read as capture read it (grain decided the same way)
        capt, _, ltext = capt.partition('|')
        ln = Line(rgb, g, box, ltext)
        f = ln.f
        try:
            cap = float(capt)
        except ValueError:
            rows = ln.ink.sum(1)
            cap = float((rows >= 0.4 * rows.max()).sum()) / f / 0.55 if rows.max() else 10.0
        Hs, Ws = ln.skel.shape
        # the written centre lines (of this line, when paths say which line they belong to), 1 px wide in the same frame
        wr = Image.new('L', (Ws, Hs), 0)
        dr = ImageDraw.Draw(wr)
        for p in paths:
            if tagged and p.get('line') != li:
                continue
            pts = [((x - ln.ox) * f, (y - ln.oy) * f) for x, y, *_ in (p['points'] if isinstance(p, dict) else p)]
            if len(pts) == 1:
                dr.point(pts[0], fill=255)
            else:
                dr.line(pts, fill=255, width=1)
        wsk = np.asarray(wr) > 0
        x0, y0, x1, y1 = [(v - o) * f for v, o in zip(box, (ln.ox, ln.oy, ln.ox, ln.oy))]
        inside = np.zeros_like(wsk)
        inside[max(0, int(y0)):int(math.ceil(y1)), max(0, int(x0)):int(math.ceil(x1))] = True
        wsk &= inside
        rsk = ln.skel & inside
        tol = ln.sw / 2 + max(f, 0.05 * cap * f)
        if not wsk.any() or not rsk.any():
            res.append({'box': box, 'recall': 0, 'precision': 0, 'f': 0})
            continue
        dw = ndi.distance_transform_edt(~wsk)
        dref = ndi.distance_transform_edt(~rsk)
        recall = float((dw[rsk] <= tol).mean())
        precision = float((dref[wsk] <= tol).mean())
        fsc = 2 * recall * precision / max(recall + precision, 1e-9)
        res.append({'box': box, 'recall': round(recall, 3), 'precision': round(precision, 3), 'f': round(fsc, 3),
                    'mean_px': round(float((dw[rsk].mean() + dref[wsk].mean()) / 2 / f), 2)})
        if sheet:
            ov = np.stack([np.full(wsk.shape, 255, np.uint8)] * 3, -1)
            ov[ndi.binary_dilation(rsk)] = (230, 60, 60)
            ov[ndi.binary_dilation(wsk)] = (40, 90, 230)
            ov[ndi.binary_dilation(rsk) & ndi.binary_dilation(wsk)] = (40, 40, 40)
            ref_im = (np.stack([1 - 0.8 * ln.ink] * 3, -1) * 255).astype(np.uint8)
            rows += [Image.fromarray(ref_im), Image.fromarray(ov)]
    if sheet and rows:
        W = max(r.width for r in rows)
        sh = Image.new('RGB', (W, sum(r.height + 4 for r in rows)), (200, 200, 200))
        y = 0
        for r in rows:
            sh.paste(r, (0, y))
            y += r.height + 4
        sh.save(sheet)
    allr = [r for r in res if 'mean_px' in r]
    tot = {'recall': round(float(np.mean([r['recall'] for r in allr])), 3) if allr else 0,
           'precision': round(float(np.mean([r['precision'] for r in allr])), 3) if allr else 0}
    tot['f'] = round(2 * tot['recall'] * tot['precision'] / max(tot['recall'] + tot['precision'], 1e-9), 3)
    return {'lines': res, 'all': tot}


# ---------------------------------------------------------------- render
def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def coverage(paths, size, pen, ss=4):
    """ink coverage 0..1 of written paths: each point a disc of radius pen × p / 2, each segment the hull between two
    discs, drawn at ss× and averaged down"""
    W, H = size
    im = Image.new('L', (W * ss, H * ss), 0)
    dr = ImageDraw.Draw(im)
    for path in paths:
        pts = path['points'] if isinstance(path, dict) else path
        w = path.get('width', pen) if isinstance(path, dict) else pen
        P = [(p[0] * ss, p[1] * ss, max(w * (p[2] if len(p) > 2 else 1), 0.05) * ss / 2) for p in pts]
        for x, y, r in P:
            dr.ellipse((x - r, y - r, x + r, y + r), fill=255)
        for (xa, ya, ra), (xb, yb, rb) in zip(P, P[1:]):
            dx, dy = xb - xa, yb - ya
            L = (dx * dx + dy * dy) ** 0.5
            if L < 1e-9:
                continue
            nx, ny = -dy / L, dx / L
            dr.polygon([(xa + nx * ra, ya + ny * ra), (xb + nx * rb, yb + ny * rb), (xb - nx * rb, yb - ny * rb), (xa - nx * ra, ya - ny * ra)], fill=255)
    return np.asarray(im.resize((W, H), Image.BOX), np.float32) / 255.0


def render(paths, size, pen, ink='#141414', paper='#ffffff', under=None):
    """paths in ink on paper; `under` paths first, in a pale mix of the two (a specimen's stand-in letters)"""
    a, b = np.array(hex_rgb(ink), np.float32), np.array(hex_rgb(paper), np.float32)
    img = np.broadcast_to(b, (size[1], size[0], 3)).astype(np.float32)
    if under:
        pale = b + (a - b) * 0.3
        img = img + (pale - img) * coverage(under, size, pen)[..., None]
    img = img + (a - img) * coverage(paths, size, pen)[..., None]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


def load_paths(path):
    d = json.loads(Path(path).read_text(encoding='utf-8'))
    if isinstance(d, dict):
        return d.get('paths', []), d.get('size'), d.get('pen')
    return d, None, None


# ---------------------------------------------------------------- command line
def main(argv=None):
    # a console that cannot show a letter (少 on a Windows code page) gets '?', not a crash before the hand is written
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(errors='replace')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    f = sub.add_parser('find')
    f.add_argument('ref'); f.add_argument('--sheet'); f.add_argument('--region')
    c = sub.add_parser('capture')
    c.add_argument('ref'); c.add_argument('--line', action='append', default=[]); c.add_argument('--lines')
    c.add_argument('--name', default='hand'); c.add_argument('--out'); c.add_argument('--sheet')
    c.add_argument('--keep', type=int, default=4); c.add_argument('--base', default='hand')
    s = sub.add_parser('score')
    s.add_argument('ref'); s.add_argument('paths'); s.add_argument('--line', action='append', default=[])
    s.add_argument('--pen', type=float); s.add_argument('--sheet')
    r = sub.add_parser('render')
    r.add_argument('paths'); r.add_argument('out')
    r.add_argument('--size'); r.add_argument('--pen', type=float); r.add_argument('--ink', default='#141414'); r.add_argument('--paper', default='#ffffff')
    r.add_argument('--under', help='more paths, drawn first and paler')
    a = ap.parse_args(argv)
    if a.cmd == 'find':
        out = find(a.ref, [float(v) for v in a.region.split(',')] if a.region else None, a.sheet)
        for r in out:
            print(f"{r['n']:3d}  box {r['box']}  marks {r['marks']}  size {r['size']} px  slant {r['slant']}°  pen {r['pen']} px  joined {r['joined']}")
        if a.sheet:
            print(f'contact sheet: {a.sheet}')
    elif a.cmd == 'capture':
        specs = [parse_line(x) for x in a.line]
        if a.lines:
            for it in json.loads(Path(a.lines).read_text(encoding='utf-8')):
                specs.append((it['box'], it['text']))
        if not specs:
            raise SystemExit('hand capture: give at least one --line "x0,y0,x1,y1:text" (or --lines lines.json)')
        hand, lines = capture(a.ref, specs, a.name, a.keep, a.base, a.sheet)
        if a.out:
            Path(a.out).write_text(json.dumps(hand, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        m, pen = hand['metrics'], hand['pen']
        print(f"hand {hand['name']}: {len(hand['letters'])} letters from {sum(hand['counts'].values())} instances; "
              f"x-height {m['xHeight']}, ascender {m['ascender']}, descender {m['descender']} (of the cap height); slant {m['slant']}°; "
              f"gap {m['gap']}, space {m['space']}{', line ' + str(m['lineHeight']) if 'lineHeight' in m else ''}; pen {pen['px']} px ({pen['width']} of the cap); "
              f"ink {pen['ink']} on {pen['paper']}; joins {hand['joins']}")
        for L in hand['from']['lines']:
            print(f"  line \"{L['text']}\": cap {L['cap']} px, slant {L['slant']}°")
            for wd in L['words']:
                print(f"    {wd['text']!r:24} box {wd['box']}  baseline {wd['baseline']}")
        print('  letters: ' + ' '.join(f"{ch}×{n}" for ch, n in hand['counts'].items()))
        if a.out:
            print(f'wrote {a.out}')
        if a.sheet:
            print(f'sheet: {a.sheet}')
    elif a.cmd == 'score':
        paths, _, pen = load_paths(a.paths)
        specs = [parse_line(x, need_text=False) for x in a.line]
        out = score(a.ref, paths, specs, a.pen or pen, a.sheet)
        for r in out['lines']:
            print(f"  box {r['box']}: recall {r['recall']}, precision {r['precision']}, F {r['f']}" + (f", mean {r['mean_px']} px" if 'mean_px' in r else ''))
        print(f"all: recall {out['all']['recall']}, precision {out['all']['precision']}, F {out['all']['f']}")
    elif a.cmd == 'render':
        paths, size, pen = load_paths(a.paths)
        if a.size:
            size = [int(v) for v in a.size.split(',')]
        if not size:
            xs = [p[0] for q in paths for p in (q['points'] if isinstance(q, dict) else q)]
            ys = [p[1] for q in paths for p in (q['points'] if isinstance(q, dict) else q)]
            size = [int(max(xs) + 10), int(max(ys) + 10)]
        under = load_paths(a.under)[0] if a.under else None
        render(paths, size, a.pen or pen or 1.0, a.ink, a.paper, under).save(a.out)
        print(f'wrote {a.out} ({size[0]}x{size[1]})')


if __name__ == '__main__':
    sys.exit(main())
