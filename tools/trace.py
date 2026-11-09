"""Trace the centre lines of a printed line drawing into SVG path data for one strokes system (flat-editorial-1; the worked example is recipes/line-geometry/hundred-patterns).

    python trace.py <image> <out.path> [--exclude x0,y0,x1,y1 ...] [--level 0.5] [--spur 6] [--eps 0.3] [--sigma 1.0]
                    [--channel r] [--dark] [--speck 30] [--corners 50] [--blobs knots.png --thick 3.0] [--sheet check.png]

The drawing is light lines on a dark ground (white ink on blue stock: the red channel separates them best; --dark for
dark lines on a light ground). Steps: coverage from the channel between the ground's median and the ink's 99.5th
percentile; a mask at --level, specks under --speck px dropped, --exclude boxes (type set separately) cleared; the
skeleton (tools/hand.py: Zhang-Suen thinning, the skeleton graph, short whiskers pruned); every chain pulled to the
line's sub-pixel centre (the coverage centroid along the chain's normal), junction ends moved to the junction's centre,
split at sharp corners (turns over --corners deg) whose vertex goes where the two sides' fitted lines meet (draw with
"join": "miter"), each piece smoothed (gaussian sigma px) and simplified (Ramer-Douglas-Peucker eps px). --blobs writes
the thick parts (half-width over --thick px: fan tips, acute knots, where centre lines leave holes) as a white RGBA mask
of the drawing's own coverage, for an image system in the same layer. Prints the pen width (ink area over traced length)
and the counts; writes one SVG path ("M x y L ... [Z]" per chain) for a strokes system's "svg": ["file:…"]."""
import argparse, math, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[1]   # tools/trace.py: the project root
sys.path.insert(0, str(ROOT / 'tools'))
import hand as H  # noqa: E402  (zhang_suen, skeleton_graph, prune, smooth_chain, rdp)


def bilinear(img, x, y):
    """img sampled at pixel-centre coordinates (x, y) (x = col + 0.5)"""
    h, w = img.shape
    fx, fy = x - 0.5, y - 0.5
    x0, y0 = int(math.floor(fx)), int(math.floor(fy))
    if x0 < 0 or y0 < 0 or x0 + 1 >= w or y0 + 1 >= h:
        return 0.0
    ax, ay = fx - x0, fy - y0
    return ((1 - ax) * (1 - ay) * img[y0, x0] + ax * (1 - ay) * img[y0, x0 + 1]
            + (1 - ax) * ay * img[y0 + 1, x0] + ax * ay * img[y0 + 1, x0 + 1])


def centre(pts, cov, reach=3.0, step=0.5):
    """each interior point moved along its normal to the coverage centroid across the line (bounded by reach px)"""
    out = pts.copy()
    n = len(pts)
    offs = np.arange(-reach, reach + 1e-9, step)
    for i in range(2, n - 2):
        t = pts[min(n - 1, i + 2)] - pts[max(0, i - 2)]
        L = math.hypot(*t)
        if L < 1e-6:
            continue
        nx, ny = -t[1] / L, t[0] / L
        wsum = msum = 0.0
        for o in offs:
            v = bilinear(cov, pts[i, 0] + o * nx, pts[i, 1] + o * ny)
            wsum += v
            msum += v * o
        if wsum > 1e-6:
            d = max(-1.5, min(1.5, msum / wsum))
            out[i] = pts[i] + d * np.array([nx, ny])
    return out


def line_fit(p):
    """a line through points by principal axis: (centroid, direction, rms distance off it)"""
    c = p.mean(axis=0)
    u, s, vt = np.linalg.svd(p - c)
    d = vt[0]
    r = (p - c) @ np.array([-d[1], d[0]])
    return c, d, float(np.sqrt(np.mean(r * r)))


def snap_corners(pts, k=4, turn=50.0, near=2, far=8, straight=0.6, reach=5.0):
    """split a dense chain at its sharp corners: where the heading turns more than `turn` degrees over k points, fit a
    line on each side (points near..far away), and put the corner where the two lines meet (thinning cuts corners and
    smoothing rounds them; a drawn square has none of that). Returns pieces whose shared ends are the corners."""
    n = len(pts)
    if n < 2 * far + 3:
        return [pts]
    ang = np.zeros(n)
    for i in range(k, n - k):
        a, b = pts[i] - pts[i - k], pts[i + k] - pts[i]
        la, lb = math.hypot(*a), math.hypot(*b)
        if la > 1e-6 and lb > 1e-6:
            ang[i] = math.degrees(math.acos(max(-1.0, min(1.0, float(a @ b) / (la * lb)))))
    corners, last = [], -10 ** 9
    for i in range(far, n - far):
        if ang[i] < turn or ang[i] < ang[max(0, i - k):i + k + 1].max() or i - last < 2 * far:
            continue
        c1, d1, r1 = line_fit(pts[i - far:i - near + 1])
        c2, d2, r2 = line_fit(pts[i + near:i + far + 1])
        if r1 > straight or r2 > straight:
            continue
        den = d1[0] * d2[1] - d1[1] * d2[0]
        if abs(den) < 1e-6:
            continue
        t = ((c2[0] - c1[0]) * d2[1] - (c2[1] - c1[1]) * d2[0]) / den
        X = c1 + t * d1
        if math.hypot(*(X - pts[i])) > reach:
            continue
        corners.append((i, X))
        last = i
    if not corners:
        return [pts]
    pieces, start, head = [], 0, pts[0]
    for i, X in corners:
        body = pts[start:i - near + 1] if start == 0 else pts[start + near:i - near + 1]
        piece = np.vstack([head[None, :], body[1:] if start == 0 else body, X[None, :]]) if len(body) else np.vstack([head, X])
        pieces.append(piece)
        start, head = i, X
    tail = pts[start + near:]
    pieces.append(np.vstack([head[None, :], tail]) if len(tail) else np.vstack([head, pts[-1]]))
    return pieces


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument('image')
    ap.add_argument('out')
    ap.add_argument('--exclude', nargs='*', default=[])
    ap.add_argument('--level', type=float, default=0.5)
    ap.add_argument('--spur', type=int, default=6)
    ap.add_argument('--eps', type=float, default=0.3)
    ap.add_argument('--sigma', type=float, default=1.0)
    ap.add_argument('--channel', default='r')
    ap.add_argument('--dark', action='store_true')
    ap.add_argument('--speck', type=int, default=30)
    ap.add_argument('--sheet')
    ap.add_argument('--blobs', help='write the thick parts (where lines merge into solid ink) as a white RGBA mask')
    ap.add_argument('--thick', type=float, default=2.2, help='half-width px above which ink is a blob, not a line')
    ap.add_argument('--corners', type=float, default=50.0, help='turn in degrees that makes a corner (0: no snapping)')
    a = ap.parse_args(argv)

    rgb = np.asarray(Image.open(a.image).convert('RGB')).astype(np.float64)
    ch = {'r': 0, 'g': 1, 'b': 2}.get(a.channel)
    g = rgb[:, :, ch] if ch is not None else rgb @ np.array([0.2126, 0.7152, 0.0722])
    if a.dark:
        g = 255.0 - g
    lo, hi = float(np.median(g)), float(np.percentile(g, 99.5))
    cov = np.clip((g - lo) / max(hi - lo, 1.0), 0, 1)
    for box in a.exclude:
        x0, y0, x1, y1 = [int(round(float(v))) for v in box.split(',')]
        cov[y0:y1, x0:x1] = 0
    mask = ndi.gaussian_filter(cov, 0.6) > a.level
    lab, n = ndi.label(mask, structure=np.ones((3, 3)))
    sizes = ndi.sum(mask, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool)
    keep[1:] = sizes >= a.speck
    mask = keep[lab]
    cov = np.where(ndi.binary_dilation(mask, iterations=2), cov, 0)

    skel = H.zhang_suen(mask)
    nodes, edges = H.skeleton_graph(skel)
    edges = H.prune(nodes, edges, a.spur)
    centroid = [np.mean([[c + 0.5, r + 0.5] for r, c in nd['px']], axis=0) for nd in nodes]

    paths, total_len, npts = [], 0.0, 0
    for e in edges:
        pts = np.array([[c + 0.5, r + 0.5] for r, c in e['px']], np.float64)
        if len(pts) < 2:
            continue
        if e['a'] >= 0 and nodes[e['a']]['kind'] == 'j':
            pts[0] = centroid[e['a']]
        if e['b'] >= 0 and nodes[e['b']]['kind'] == 'j':
            pts[-1] = centroid[e['b']]
        closed = bool(e.get('closed'))
        pts = centre(pts, cov)
        pieces = snap_corners(pts, turn=a.corners) if a.corners > 0 else [pts]
        out = []
        for pc in pieces:
            pc = H.smooth_chain(pc, a.sigma, closed=closed and len(pieces) == 1)
            pc = np.asarray(pc)[H.rdp(pc, a.eps)]
            out.append(pc if not out else pc[1:])
        pts = np.vstack(out)
        seg = np.hypot(*np.diff(pts, axis=0).T).sum() if len(pts) > 1 else 0.0
        total_len += seg
        npts += len(pts)
        paths.append((pts, closed))

    def f(v):
        return f'{v:.2f}'.rstrip('0').rstrip('.')
    parts = []
    for pts, closed in paths:
        s = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]) + ''.join('L' + f(p[0]) + ' ' + f(p[1]) for p in pts[1:])
        parts.append(s + ('Z' if closed else ''))
    Path(a.out).write_text('\n'.join(parts) + '\n')
    area = float(cov[mask | ndi.binary_dilation(mask)].sum())
    print(f'paths {len(paths)}  points {npts}  length {total_len:.0f} px  pen width {area / max(total_len, 1):.2f} px  '
          f'(ground {lo:.0f}, ink {hi:.0f}, junctions {sum(1 for nd in nodes if nd["kind"] == "j")})')
    if a.blobs:
        # where lines merge into solid ink (a fan's tip, an acute junction) the pen's centre lines leave holes: keep the
        # drawing's own coverage there, grown back from the thick core to the blob's edge
        dist = ndi.distance_transform_edt(mask)
        core = dist > a.thick
        region = ndi.binary_dilation(core, iterations=int(math.ceil(a.thick)) + 2) & ndi.binary_dilation(mask, iterations=1)
        alpha = np.where(region, np.clip((cov - 0.1) / 0.75, 0, 1), 0.0)   # the scan's grain inside the knot is not ink
        rgba = np.zeros(alpha.shape + (4,), np.uint8)
        rgba[:, :, :3] = 255
        rgba[:, :, 3] = np.clip(alpha * 255 + 0.5, 0, 255).astype(np.uint8)
        Image.fromarray(rgba, 'RGBA').save(a.blobs)
        lab2, nb = ndi.label(core, structure=np.ones((3, 3)))
        print(f'blobs {nb}  ({int(region.sum())} px) -> {a.blobs}')
    if a.sheet:
        im = Image.fromarray((np.clip(cov, 0, 1) * 120).astype(np.uint8)).convert('RGB')
        d = ImageDraw.Draw(im)
        for pts, closed in paths:
            xy = [tuple(p) for p in pts] + ([tuple(pts[0])] if closed else [])
            d.line(xy, fill=(255, 60, 40), width=1)
        im.save(a.sheet)
        print('sheet', a.sheet)


if __name__ == '__main__':
    main(sys.argv[1:])
