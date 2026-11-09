"""Measurements a bot can act on: edge hardness, orientation, palette, strokes, grain, pixel grid, motion type.

Shared by tools/analyze.py (trace.json) and tools/compare.py (metrics.json); numpy, scipy and PIL only.

  python tools/metrics.py path/to/image.png          # every still-image measure as JSON

Every measuring function takes one image or a list of frames: H×W×3 floats in 0..1, sRGB-encoded as decoded
from the file (or H×W grey). A list is pooled: samples from every frame feed one summary. Results are plain
JSON-able dicts. Angles are degrees as seen on screen: 0° = horizontal, 90° = vertical, counter-clockwise
positive. Lengths are pixels of the image measured (compare.py measures ours at the reference's size).

  edges(img)          hardness 0..1 (how much of each transition happens inside one pixel), 10–90 % width
  orientation(img)    structure-tensor rose (36 bins over 0..180°), dominant angles, coherence, linearity,
                      parallel, radial / tangential / spiral about a centre
  palette_stats(img)  the colours that matter (OKLab clusters covering ≥ 1 %), chroma, colourfulness, label
  strokes(img)        Zhang–Suen skeleton of the ink: width, curvature, density, topology, line_likeness
  grain(img)          amplitude of the fine texture in flat regions and its size
  pixel_grid(img)     art-pixel size and phase of drawn pixels (1 = none), per region when grids mix
  screen(img)         a regular screen (halftone, line screen, ordered dither): period, angles, dot cell
  gradient_stops(img) the picture's tones as 8 [luma, '#hex'] stops for ["gradientMap", {"stops": …}]
  convergence(img)    where many straight lines meet (a fan, a starburst): origin, ray count, angular span, reach
  staves(img)         a score's five-line staves: systems (rect, staves, spacing, bar lines, drift) for strokes staff / notes
  motion_pairs(...)   per consecutive pair: rigid rotation, translation, change
  motion_type(...)    still | rotate | translate | pulse | flicker | flow, with the evidence
"""
import json, sys
import numpy as np
from scipy import ndimage as ndi

LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


# ---------------------------------------------------------------- helpers

def _r(x, n=3):
    """a JSON-safe rounded float (None for missing / non-finite)"""
    if x is None:
        return None
    x = float(x)
    return round(x, n) if np.isfinite(x) else None


def as_frames(x):
    """one image (H×W or H×W×C) or a list / 4-D stack of them → list of float32 arrays"""
    if isinstance(x, (list, tuple)):
        return [np.asarray(f, np.float32) for f in x]
    a = np.asarray(x, np.float32)
    return list(a) if a.ndim == 4 else [a]


def rgb(f):
    f = np.asarray(f, np.float32)
    return np.repeat(f[..., None], 3, axis=2) if f.ndim == 2 else f[..., :3]


def grey(f):
    """the luma analyze.py has always used: Rec. 709 weights on the sRGB-encoded values"""
    f = np.asarray(f, np.float32)
    return f if f.ndim == 2 else f[..., :3] @ LUMA


def wquant(v, w, q):
    """weighted quantile (q in 0..1); None when there is nothing to weigh"""
    v = np.asarray(v, np.float64).ravel()
    w = np.asarray(w, np.float64).ravel()
    if v.size == 0 or not np.isfinite(w).all() or w.sum() <= 0:
        return None
    o = np.argsort(v, kind="stable")
    c = np.cumsum(w[o])
    return float(v[o][min(int(np.searchsorted(c, q * c[-1])), v.size - 1)])


def otsu(g):
    """Otsu's threshold of a 0..1 grey image (the middle of the best plateau, so 0/1 images split at 0.5)"""
    h, e = np.histogram(g, bins=256, range=(0.0, 1.0))
    p = h.astype(np.float64) / max(h.sum(), 1)
    mids = (e[:-1] + e[1:]) / 2
    w0 = np.cumsum(p)
    m = np.cumsum(p * mids)
    w1 = 1 - w0
    sb = np.where((w0 > 1e-9) & (w1 > 1e-9), (m[-1] * w0 - m) ** 2 / (w0 * w1 + 1e-12), 0.0)
    best = np.flatnonzero(sb >= sb.max() * (1 - 1e-6))
    return float(e[best[len(best) // 2] + 1])


def _resize_grey(g, size):
    from PIL import Image
    return np.asarray(Image.fromarray(g.astype(np.float32), mode="F").resize(size, Image.BOX), np.float32)


def srgb_to_oklab(c):
    """sRGB-encoded 0..1 (…×3) → OKLab (L 0..1, a/b about ±0.4)"""
    c = np.clip(np.asarray(c, np.float32), 0, 1)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929],
                   [0.2119034982, 0.6806995451, 0.1073969566],
                   [0.0883024619, 0.2817188376, 0.6299787005]], np.float32)
    m2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468],
                   [1.9779984951, -2.4285922050, 0.4505937099],
                   [0.0259040371, 0.7827717662, -0.8086757660]], np.float32)
    return np.cbrt(lin @ m1.T) @ m2.T


def _hex(c):
    c = np.clip(np.round(np.asarray(c, np.float64) * 255), 0, 255).astype(int)
    return "#%02x%02x%02x" % tuple(c[:3])


# ---------------------------------------------------------------- edge hardness

def _profiles(g, ys, xs, ny, nx, T, step):
    t = np.arange(-T, T + step / 2, step, dtype=np.float32)
    Y = ys[:, None] + t[None, :] * ny[:, None]
    X = xs[:, None] + t[None, :] * nx[:, None]
    v = ndi.map_coordinates(g, [Y.ravel(), X.ravel()], order=1, mode="nearest").reshape(Y.shape)
    return t, v


def _rise(t, v, step, span):
    """per profile (rows, uphill along +t): hardness = the largest rise inside one grid pixel (span px along the
    normal, 1 on the axes … √2 on diagonals), the 10–90 % width, the contrast, whether both crossings were found,
    and the plateau noise relative to the contrast"""
    n, m = v.shape
    c = m // 2
    lo, hi = v[:, :c + 1].min(1), v[:, c:].max(1)
    d = hi - lo
    q = np.clip((v - lo[:, None]) / np.maximum(d, 1e-6)[:, None], 0, 1)
    L = np.clip(np.round(span / step).astype(int), 1, m - 1)
    h = np.zeros(n, np.float32)
    for Lk in np.unique(L):
        rows = L == Lk
        rise = q[rows, Lk:] - q[rows, :-Lk]
        start = (t[:m - Lk] >= -(Lk * step + 1.5)) & (t[:m - Lk] <= 1.5)
        h[rows] = rise[:, start].max(1)
    k = np.arange(m - 1)
    up = (q[:, :-1] < 0.5) & (q[:, 1:] >= 0.5)
    kc = np.where(up, np.abs(k - c), 10 ** 6).argmin(1)
    has = up[np.arange(n), kc]
    K = np.arange(m)[None, :]
    i10 = np.where((q <= 0.1) & (K <= kc[:, None]), K, -1).max(1)
    i90 = np.where((q >= 0.9) & (K >= kc[:, None] + 1), K, m).min(1)
    found = has & (i10 >= 0) & (i90 < m)
    r = np.arange(n)
    a = np.clip(i10, 0, m - 2)
    t10 = t[a] + np.clip((0.1 - q[r, a]) / np.maximum(q[r, a + 1] - q[r, a], 1e-6), 0, 1) * step
    b = np.clip(i90, 1, m - 1)
    t90 = t[b - 1] + np.clip((0.9 - q[r, b - 1]) / np.maximum(q[r, b] - q[r, b - 1], 1e-6), 0, 1) * step
    quarter = max(2, m // 4)
    noise = np.maximum(v[:, :quarter].std(1), v[:, -quarter:].std(1)) / np.maximum(d, 1e-6)
    return h, np.where(found, t90 - t10, np.nan), d, found, noise


def edges(frames, samples=3000, seed=0):
    """Edge hardness: how much of each transition happens inside one pixel (a step edge ≈ 1, a blurred one
    low) and its 10–90 % rise distance. Edges are found on a lightly smoothed image (grain makes no edges) and
    measured on the raw one, along the gradient, up to `samples` of them, weighted by their contrast.
      hardness   weighted median, 0..1          hist  shares in [0,.2) [.2,.4) [.4,.6) [.6,.8) [.8,1]
      width_px   weighted median 10–90 % width (a sharp edge reads ≈ 0.8: the pixel itself)
      blur_px    the Gaussian σ that would make that width (0 for sharp edges): post.blur radius ≈ blur_px / 1.64
      edge_share edge pixels per image pixel     contrast  median step height of the measured edges
      soft_share share of the edges softer than 0.4 (a few crisp shapes over soft glows still count as soft)
      ramp_share share of the picture in smooth tonal ramps, gradients rather than flats or edges (≈ 0 for flat
                 fills, line work and 1-bit; 0.2+ for colour fields, glows, airbrush and photographs)"""
    fl = as_frames(frames)
    rng = np.random.default_rng(seed)
    per = max(300, samples // max(len(fl), 1))
    H, Wd, D = [], [], []
    n_edge = n_px = 0
    ramps = []
    for f in fl:
        g = grey(f)
        hh, ww = g.shape
        if min(hh, ww) < 16:
            continue
        ramps.append(_ramp_share(g))
        s = ndi.gaussian_filter(g, 1.0)
        gx, gy = ndi.sobel(s, 1) / 8.0, ndi.sobel(s, 0) / 8.0
        mag = np.hypot(gx, gy)
        thr = max(0.012, 0.2 * float(np.percentile(mag, 99.8)))
        sec = np.round(np.arctan2(gy, gx) / (np.pi / 4)).astype(np.int8) % 4
        P = np.pad(mag, 1)
        c = P[1:-1, 1:-1]
        pairs = ((P[1:-1, 2:], P[1:-1, :-2]), (P[2:, 2:], P[:-2, :-2]), (P[2:, 1:-1], P[:-2, 1:-1]), (P[2:, :-2], P[:-2, 2:]))
        keep = np.zeros(c.shape, bool)
        for k, (a, b) in enumerate(pairs):
            keep |= (sec == k) & (c >= a) & (c > b)
        keep &= mag > thr
        keep[:3], keep[-3:], keep[:, :3], keep[:, -3:] = False, False, False, False
        idx = np.flatnonzero(keep)
        n_edge += idx.size
        n_px += g.size
        if idx.size == 0:
            continue
        if idx.size > per:
            idx = np.sort(rng.choice(idx, per, replace=False))
        ys, xs = np.divmod(idx, ww)
        ys, xs = ys.astype(np.float32), xs.astype(np.float32)
        nx, ny = gx.flat[idx] / mag.flat[idx], gy.flat[idx] / mag.flat[idx]
        span = 1.0 / np.maximum(np.abs(nx), np.abs(ny))
        t, v = _profiles(g, ys, xs, ny, nx, 8.0, 0.25)
        h, w, d, found, noise = _rise(t, v, 0.25, span)
        redo = ~found & (d > 0.05)
        if redo.any():                                # soft edges: the ramp runs past ±8 px, look ±32 px
            t2, v2 = _profiles(g, ys[redo], xs[redo], ny[redo], nx[redo], 32.0, 1.0)
            h2, w2, d2, f2, n2 = _rise(t2, v2, 1.0, span[redo])
            h[redo], w[redo], d[redo], found[redo], noise[redo] = h2, w2, d2, f2, n2
        ok = found & (d >= 0.05) & (noise < 0.35)
        H.append(h[ok]), Wd.append(w[ok]), D.append(d[ok])
    ramp = _r(np.mean(ramps)) if ramps else None
    if not H or sum(x.size for x in H) < 8:
        return {"hardness": None, "hist": None, "width_px": None, "width_p90": None, "blur_px": None,
                "contrast": None, "edge_share": _r(n_edge / max(n_px, 1), 4), "samples": int(sum(x.size for x in H)),
                "soft_share": None, "ramp_share": ramp}
    H, Wd, D = np.concatenate(H), np.concatenate(Wd), np.concatenate(D)
    width = wquant(Wd, D, 0.5)
    hist = np.histogram(H, bins=5, range=(0, 1), weights=D)[0] / D.sum()
    return {"hardness": _r(wquant(H, D, 0.5)), "hist": [_r(x) for x in hist], "width_px": _r(width, 2),
            "width_p90": _r(wquant(Wd, D, 0.9), 2), "blur_px": _r(np.sqrt(max(width ** 2 - 0.8 ** 2, 0)) / 2.563, 2),
            "contrast": _r(wquant(D, D, 0.5)), "edge_share": _r(n_edge / max(n_px, 1), 4), "samples": int(H.size),
            "soft_share": _r(D[H < 0.4].sum() / D.sum()), "ramp_share": ramp}


def _ramp_share(g, work=512):
    """share of the picture in smooth tonal ramps: on the image scaled to ≤ 512 px (fine enough that hatching and
    hairlines stay edges instead of averaging into tones), the slope of a σ 2 blur is visible (≥ 0.4 % of full
    range per px) but gentle, and no strong edge is within 3 px"""
    hh, ww = g.shape
    f = max(hh, ww) / work
    if f > 1:
        g = _resize_grey(g, (max(8, round(ww / f)), max(8, round(hh / f))))
    side = max(g.shape)                                   # slopes in "full range per picture width" units
    s = ndi.gaussian_filter(g, 2.0)
    gm = np.hypot(ndi.sobel(s, 0), ndi.sobel(s, 1)) / 8 * side
    near_edge = ndi.maximum_filter(np.hypot(ndi.sobel(g, 0), ndi.sobel(g, 1)) / 8 > 0.12, size=7)
    return float(((gm >= 1.0) & (gm < 10.0) & ~near_edge).mean())


# ---------------------------------------------------------------- orientation

def _orient_field(g, work=512, si=2.5):
    hh, ww = g.shape
    f = max(hh, ww) / work
    if f > 1:
        g = _resize_grey(g, (max(8, round(ww / f)), max(8, round(hh / f))))
    else:
        f = 1.0
    gx = ndi.gaussian_filter(g, 1.0, order=(0, 1))
    gy = ndi.gaussian_filter(g, 1.0, order=(1, 0))
    J11, J22, J12 = (ndi.gaussian_filter(a, si) for a in (gx * gx, gy * gy, gx * gy))
    tr, dd = J11 + J22, J11 - J22
    rt = np.sqrt(dd * dd + 4 * J12 * J12)
    coh = rt / (tr + 1e-12)
    energy = np.sqrt(np.maximum(tr, 0))
    w = coh * energy
    theta = 0.5 * np.arctan2(2 * J12, dd) + np.pi / 2              # along the structure (image coords, y down)
    # curvature of the structure lines: how fast the doubled-angle field turns along the structure (rad / px)
    ws = ndi.gaussian_filter(w, si) + 1e-12
    vx = ndi.gaussian_filter(dd / (rt + 1e-12) * w, si) / ws
    vy = ndi.gaussian_filter(2 * J12 / (rt + 1e-12) * w, si) / ws
    nv = np.hypot(vx, vy) + 1e-12
    vx, vy = vx / nv, vy / nv
    vxy, vxx = np.gradient(vx)
    vyy, vyx = np.gradient(vy)
    tx, ty = np.cos(theta), np.sin(theta)
    kappa = 0.5 * np.hypot(tx * vxx + ty * vxy, tx * vyx + ty * vyy)
    return theta, w, coh, energy, kappa, f


def orientation(frames, centre=None, work=512):
    """Structure-tensor orientation (Gaussian derivatives σ 1, integration σ 2.5 on the image scaled to ≤ 512 px).
      rose        36 shares over 0..180° (bin k = 5k°), coherence × gradient weighted
      dominant    up to three peaks [{angle, share}] (share = rose mass within ±10°); angle = the first
      coherence   0 isotropic (noise, blobs) … 1 everything oriented
      linearity   how straight the oriented structure is: 1 straight lines, ~0.5 rings filling the frame,
                  < 0.25 swirls and curls (mean of exp(−curvature × a tenth of the frame))
      parallel    0 all directions … 1 everything at one angle (hatching, scanlines)
      radial      spokes about `centre` (0..1), tangential: rings about it, spiral: arms at ~45° to the radius,
                  positive when they turn counter-clockwise going outward; all three × (1 − parallel)
      centre      the centre used (px), centre_from 'foreground' (the given centroid) or 'image'"""
    fl = as_frames(frames)
    rose = np.zeros(36)
    sw = se = sce = slin = 0.0
    s2 = 0j
    rad = {}
    for fr in fl:
        g = grey(fr)
        if min(g.shape) < 16:
            continue
        theta, w, coh, energy, kappa, f = _orient_field(g, work)
        hh, ww = theta.shape
        a_screen = np.mod(-theta, np.pi)
        rose += np.bincount((np.round(np.degrees(a_screen) / 5).astype(int) % 36).ravel(), w.ravel(), 36)
        sw += w.sum()
        s2 += (w * np.exp(2j * a_screen)).sum()
        sce += (coh * energy).sum()
        se += energy.sum()
        slin += (w * np.exp(-kappa * 0.1 * min(hh, ww))).sum()
        Y, X = np.mgrid[0:hh, 0:ww].astype(np.float32)
        cands = {"image": ((g.shape[1] - 1) / 2, (g.shape[0] - 1) / 2)}
        if centre is not None:
            cands["foreground"] = (float(centre[0]), float(centre[1]))
        for name, (cx, cy) in cands.items():
            dx, dy = X - cx / f, Y - cy / f
            ok = np.hypot(dx, dy) > 0.03 * min(hh, ww)
            al = np.arctan2(dy, dx)
            acc = rad.setdefault(name, [0.0, 0.0, 0.0, (cx, cy)])
            acc[0] += (w * np.cos(2 * (theta - al)))[ok].sum()
            acc[1] += -(w * np.sin(2 * (theta - al)))[ok].sum()     # minus: image y runs down, the screen's up
            acc[2] += w[ok].sum()
    if sw <= 1e-9:
        return {"rose": None, "bin_deg": 5, "dominant": [], "angle": None, "coherence": None, "linearity": None,
                "parallel": None, "radial": None, "tangential": None, "spiral": None, "centre": None, "centre_from": None}
    rose /= rose.sum()
    sm = (np.roll(rose, 1) + 2 * rose + np.roll(rose, -1)) / 4
    peaks = [k for k in range(36) if sm[k] >= sm[k - 1] and sm[k] > sm[(k + 1) % 36]]
    peaks.sort(key=lambda k: -sm[k])
    dom = []
    for k in peaks:
        if sm[k] < max(0.35 * sm.max(), 1.5 / 36) or len(dom) == 3:
            break
        ks = [(k + j) % 36 for j in range(-2, 3)]
        z = (rose[ks] * np.exp(2j * np.radians(np.array(ks) * 5.0))).sum()
        share = rose[ks].sum()
        if share >= 0.2:                                  # a flat rose holds 0.14 in any 25° window
            dom.append({"angle": round(float(np.degrees(np.angle(z)) / 2 % 180), 1) % 180, "share": _r(share)})
    par = abs(s2) / sw
    best, score = None, -1.0
    for name, (c2, sn, wv, cxy) in rad.items():
        if wv <= 0:
            continue
        mc, ms = c2 / wv, sn / wv
        sc = max(abs(mc), abs(ms))
        if sc > score + (0.02 if name == "image" else 0):      # the image centre has to win clearly
            best, score = (name, mc, ms, cxy), sc
    if best is None:
        rd = tg = sp = None
        cen = cfrom = None
    else:
        name, mc, ms, cxy = best
        k = 1 - par
        rd, tg, sp = max(mc, 0) * k, max(-mc, 0) * k, ms * k
        cen, cfrom = [_r(cxy[0], 1), _r(cxy[1], 1)], name
    return {"rose": [_r(x, 4) for x in rose], "bin_deg": 5, "dominant": dom, "angle": dom[0]["angle"] if dom else None,
            "coherence": _r(sce / max(se, 1e-12)), "linearity": _r(slin / sw), "parallel": _r(par),
            "radial": _r(rd), "tangential": _r(tg), "spiral": _r(sp), "centre": cen, "centre_from": cfrom}


# ---------------------------------------------------------------- palette

def palette_stats(frames, samples=65536, seed=0, tau=0.09, min_share=0.01):
    """The colours that matter: pixels clustered in OKLab (greedy leader clustering, merge distance `tau`),
    clusters covering ≥ 1 % counted.
      count       colours that matter        colours  [{hex, share, L, C}] (≤ 12, by share)
      chroma_*    OKLab chroma of the pixels (0 grey … ~0.32 pure sRGB primaries): mean, median, p95;
                  ours / ref chroma is the post.grade saturation factor
      colourfulness  Hasler–Süsstrunk M (0 none, 15 slight, 33 moderate, 59 quite, 82 high, 109 extreme)
      flatness    share of pixels within 0.035 of a counted colour (1 = flat fills, low = gradients / photos)
      two_tone    share of the two largest colours (≥ 0.9 with more colours counted: two tones plus edge blends)
      exact_colours  distinct 8-bit colours among the sampled pixels when ≤ 64 (an indexed palette), else None
      label       '1-bit' (two flat colours), 'monochrome' (greys), 'duotone' (every colour on one line between
                  two ends, given in `ends`), 'limited' (≤ 8 flat colours, flatness ≥ 0.8), 'full'"""
    fl = [rgb(f) for f in as_frames(frames)]
    rng = np.random.default_rng(seed)
    px = []
    for f in fl:
        p = f.reshape(-1, 3)
        k = max(1, samples // len(fl))
        px.append(p[np.sort(rng.choice(p.shape[0], k, replace=False))] if p.shape[0] > k else p)
    px = np.concatenate(px).astype(np.float32)
    lab = srgb_to_oklab(px)
    n = lab.shape[0]
    q = np.floor(lab / (tau / 3)).astype(np.int64) + 512
    key = (q[:, 0] * 1024 + q[:, 1]) * 1024 + q[:, 2]
    uk, inv, cnt = np.unique(key, return_inverse=True, return_counts=True)
    inv = inv.ravel()
    cl = np.stack([np.bincount(inv, lab[:, i], uk.size) for i in range(3)], 1) / cnt[:, None]
    assigned = np.full(uk.size, -1)
    centres = []
    for i in np.argsort(-cnt, kind="stable"):
        if assigned[i] >= 0:
            continue
        m = (assigned < 0) & (np.linalg.norm(cl - cl[i], axis=1) <= tau)
        assigned[m] = len(centres)
        centres.append(cl[i])
    C = np.array(centres)
    for _ in range(2):                                  # settle: nearest centre, recentre, merge close ones
        lab_of = np.argmin(((cl[:, None, :] - C[None]) ** 2).sum(-1), 1)
        wsum = np.bincount(lab_of, cnt, len(C))
        C = np.stack([np.bincount(lab_of, cnt * cl[:, i], len(C)) for i in range(3)], 1) / np.maximum(wsum, 1)[:, None]
        C = C[wsum > 0]
        order = np.argsort(-np.bincount(np.argmin(((cl[:, None, :] - C[None]) ** 2).sum(-1), 1), cnt, len(C)))
        keep = []
        for i in order:
            if all(np.linalg.norm(C[i] - C[j]) > 0.7 * tau for j in keep):
                keep.append(i)
        C = C[keep]
    lab_of = np.argmin(((cl[:, None, :] - C[None]) ** 2).sum(-1), 1)
    share = np.bincount(lab_of, cnt, len(C)) / n
    sig = np.flatnonzero(share >= min_share)
    sig = sig[np.argsort(-share[sig])]
    pix_c = lab_of[inv]
    colours = []
    for i in sig[:12]:
        mem = pix_c == i
        L, a, b = C[i]
        colours.append({"hex": _hex(px[mem].mean(0)), "share": _r(share[i]), "L": _r(L), "C": _r(np.hypot(a, b))})
    d_sig = np.sqrt(((lab[:, None, :] - C[sig][None]) ** 2).sum(-1)).min(1) if sig.size else np.full(n, 9.0)
    flat = float((d_sig <= 0.035).mean())
    chroma = np.hypot(lab[:, 1], lab[:, 2])
    R, G, B = px[:, 0] * 255, px[:, 1] * 255, px[:, 2] * 255
    rg, yb = R - G, 0.5 * (R + G) - B
    colourful = np.sqrt(rg.var() + yb.var()) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2)
    # one-dimensional palette? (every colour on a line between two ends)
    mu = lab.mean(0)
    ev, evec = np.linalg.eigh(np.cov((lab - mu).T))
    resid = float(np.sqrt(max(ev[0] + ev[1], 0)))
    proj = (lab - mu) @ evec[:, 2]
    ends = None
    if ev[2] > 1e-5:
        lo, hi = np.percentile(proj, [2, 98])
        e0, e1 = px[proj <= lo].mean(0), px[proj >= hi].mean(0)
        ends = [_hex(e0), _hex(e1)]
    count = int(sig.size)
    c95 = float(np.percentile(chroma, 95))
    if count <= 2 and flat >= 0.85 and (count < 2 or np.linalg.norm(C[sig[0]] - C[sig[1]]) >= 0.15):
        label = "1-bit" if count == 2 else "monochrome"
    elif c95 < 0.035:
        label = "monochrome"
    elif resid < 0.02 and ev[2] > 4 * (ev[0] + ev[1]):
        label = "duotone"
    elif count <= 8 and flat >= 0.8:
        label = "limited"
    else:
        label = "full"
    Ls = lab[:, 0]
    u8 = np.round(px * 255).astype(np.int32)
    exact = np.unique((u8[:, 0] << 16) | (u8[:, 1] << 8) | u8[:, 2]).size
    return {"count": count, "label": label, "colours": colours, "ends": ends if label == "duotone" else None,
            "two_tone": _r(share[sig[:2]].sum()) if sig.size else None, "exact_colours": int(exact) if exact <= 64 else None,
            "chroma_mean": _r(chroma.mean(), 4), "chroma_median": _r(np.median(chroma), 4), "chroma_p95": _r(c95, 4),
            "colourfulness": _r(colourful, 1), "flatness": _r(flat),
            "lightness": {"mean": _r(Ls.mean()), "p5": _r(np.percentile(Ls, 5)), "p95": _r(np.percentile(Ls, 95))}}


# ---------------------------------------------------------------- strokes (Zhang–Suen skeleton)

def _zs_tables():
    codes = np.arange(256)
    bits = (codes[:, None] >> np.arange(8)) & 1          # bit k = P(k+2): N, NE, E, SE, S, SW, W, NW
    B = bits.sum(1)
    A = ((bits == 0) & (np.roll(bits, -1, axis=1) == 1)).sum(1)
    P2, P4, P6, P8 = bits[:, 0], bits[:, 2], bits[:, 4], bits[:, 6]
    base = (B >= 3) & (B <= 6) & (A == 1)                # B ≥ 3, not 2: Lü & Wang (1986), keeps 2-px diagonals
    first = base & (P2 * P4 * P6 == 0) & (P4 * P6 * P8 == 0)
    second = base & (P2 * P4 * P8 == 0) & (P2 * P6 * P8 == 0)
    axial = bits[:, [0, 2, 4, 6]].sum(1)
    # Yokoi's 8-connectivity number (ring E, NE, N, NW, W, SW, S, SE): 1 = removing the pixel keeps topology
    xb = 1 - bits[:, [2, 1, 0, 7, 6, 5, 4, 3, 2]]
    yokoi = sum(xb[:, k] - xb[:, k] * xb[:, k + 1] * xb[:, k + 2] for k in (0, 2, 4, 6))
    return first, second, B, A, axial, B - axial, yokoi


ZS_FIRST, ZS_SECOND, NB_COUNT, NB_CROSS, NB_AXIAL, NB_DIAG, NB_YOKOI = _zs_tables()
_W8 = (1 << np.arange(8)).astype(np.int32)


def _offsets(wp):
    return np.array([-wp, -wp + 1, 1, wp + 1, wp, wp - 1, -1, -wp - 1], np.int64)


def thin(mask, max_iter=400):
    """Zhang–Suen thinning (1984) with Lü–Wang's fix, vectorised: each sub-iteration looks only at the current
    boundary pixels (interior pixels can never be deleted), so the cost follows the ink, not the image. Then the
    staircases it leaves are removed (simple pixels with ≥ 3 neighbours, in two checkerboard passes), so the
    skeleton is 8-thin and its length can be counted from its links."""
    hh, ww = mask.shape
    P = np.zeros((hh + 2, ww + 2), np.uint8)
    P[1:-1, 1:-1] = mask
    flat = P.ravel()
    wp = ww + 2
    offs = _offsets(wp)
    # need[r]: pixels to (re)check under sub-iteration r. A pixel's verdict depends only on its 8 neighbours, so
    # it needs a new look under a rule only after a neighbour was deleted: the work follows the thinning front.
    start = np.flatnonzero(P.astype(bool) & ~ndi.binary_erosion(P, np.ones((3, 3), bool))).astype(np.int64)
    need = [start, start.copy()]
    tables = (ZS_FIRST, ZS_SECOND)
    for step in range(2 * max_iter):
        r = step % 2
        idx = need[r]
        need[r] = idx[:0]
        if idx.size:
            idx = idx[flat[idx] == 1]
            code = (flat[idx[:, None] + offs].astype(np.int32) * _W8).sum(1)
            d = idx[tables[r][code]]
            if d.size:
                flat[d] = 0
                nb = (d[:, None] + offs).ravel()
                nb = np.unique(nb[flat[nb] == 1])
                need[r] = nb
                need[1 - r] = np.union1d(need[1 - r], nb)
        if need[0].size == 0 and need[1].size == 0:
            break
    for _ in range(2):
        changed = False
        for parity in (0, 1):
            idx = np.flatnonzero(flat)
            r, c = np.divmod(idx, wp)
            idx = idx[((r + c) & 1) == parity]
            code = (flat[idx[:, None] + offs].astype(np.int32) * _W8).sum(1)
            dele = (NB_COUNT[code] >= 3) & (NB_YOKOI[code] == 1)
            if dele.any():
                flat[idx[dele]] = 0
                changed = True
        if not changed:
            break
    return P[1:-1, 1:-1].astype(bool)


def _stroke_frame(g, rng, per, levels=None):
    hh, ww = g.shape
    t = otsu(g)
    dark = g < t
    ink = dark if dark.mean() <= 0.5 else ~dark
    polarity = "dark on light" if ink is dark else "light on dark"
    ink_share = float(ink.mean())
    out = {"ink_share": ink_share, "polarity": polarity, "area": hh * ww}
    if ink.sum() < 20 or ink_share > 0.85:
        return out
    ink_lvl = float(np.percentile(g[ink], 10 if polarity == "dark on light" else 90))
    bg_lvl = float(np.median(g[~ink]))
    if levels and (levels[1] < levels[0]) == (polarity == "dark on light"):
        bg_lvl, ink_lvl = levels                      # the coverage scale given (compare: the reference's tones)
    out["levels"] = [bg_lvl, ink_lvl]
    if abs(ink_lvl - bg_lvl) < 0.05:
        return out
    cov = np.clip((g - bg_lvl) / (ink_lvl - bg_lvl), 0, 1).astype(np.float32)
    eight = np.ones((3, 3), bool)
    holes, nh = ndi.label(~ink)
    if nh:
        hs = np.bincount(holes.ravel())
        hs[0] = 0
        ink = ink | (hs[holes] <= 4) & (holes > 0)     # pinholes in the ink are scan noise, not loops
    lab, nl = ndi.label(ink, eight)
    sizes = np.bincount(lab.ravel())
    sizes[0] = 0
    dots = int(((sizes > 0) & (sizes < 6)).sum())
    n_all = max(int(ink.sum()), 1)
    ink = ink & (sizes[lab] >= 6)
    out["dots"] = dots
    out["stroke_ink"] = float(ink.sum() / n_all)     # share of the ink that is not specks
    if ink.sum() < 20:
        return out
    core = ndi.binary_erosion(ink, eight)
    if core.sum() >= max(50, 0.25 * ink.sum()):      # tone inside the ink (fills, not hairlines): flat ≈ 0, shaded high
        out["shading"] = float(g[core].std() / abs(ink_lvl - bg_lvl))
    sk = thin(ink)
    if sk.sum() < 5:
        return out
    S = np.pad(sk, 1).astype(np.uint8)
    sflat = S.ravel()
    offs = _offsets(ww + 2)
    sidx = np.flatnonzero(sflat)
    code = (sflat[sidx[:, None] + offs].astype(np.int32) * _W8).sum(1)
    cross, nbc = NB_CROSS[code], NB_COUNT[code]
    plen = np.where(nbc == 0, 1.0, (NB_AXIAL[code] + np.sqrt(2) * NB_DIAG[code]) / 2)
    endpoints = int(((cross == 1) & (nbc <= 2)).sum())
    jmask = np.zeros(S.shape, bool)
    jmask.flat[sidx[cross >= 3]] = True
    junctions = ndi.label(jmask, eight)[1]
    chains = (S > 0) & ~ndi.binary_dilation(jmask, eight)
    slab, ns = ndi.label(chains, eight)
    plen_img = np.zeros(S.shape, np.float32)
    plen_img.flat[sidx] = plen
    seg_len = np.bincount(slab.ravel(), plen_img.ravel(), ns + 1)[1:]
    strokes_ok = seg_len >= 3
    length = float(plen.sum())
    area = float(cov[ink | ndi.binary_dilation(ink, eight)].sum())
    out.update({"length": length, "ink_area": area, "endpoints": endpoints, "junctions": int(junctions),
                "strokes": int(strokes_ok.sum()), "seg_len": seg_len[strokes_ok]})
    # samples on chain pixels: tangent by weighted PCA of the stroke's own pixels in a window, curvature by a
    # quadratic fit in that frame, width by integrating ink coverage along the normal
    good = (cross == 2) & (slab.flat[sidx] > 0)
    cidx = sidx[good]
    if cidx.size == 0:
        return out
    if cidx.size > per:
        cidx = np.sort(rng.choice(cidx, per, replace=False))
    wp = ww + 2
    ys, xs = np.divmod(cidx, wp)                      # padded coordinates
    est_w = area / max(length, 1.0)
    r = int(np.clip(round(2.5 * est_w), 8, 14))
    dy, dx = np.mgrid[-r:r + 1, -r:r + 1]
    dy, dx = dy.ravel().astype(np.float32), dx.ravel().astype(np.float32)
    gw = np.exp(-(dx * dx + dy * dy) / (2 * (r / 2) ** 2)).astype(np.float32)
    Lp = np.pad(slab, r)
    lw = Lp.shape[1]
    lab_c = slab.flat[cidx]

    def tangent(py, px):
        """weighted PCA of the stroke's own pixels in the window around (py, px): angle, pixels counted"""
        py = np.clip(py, 0, slab.shape[0] - 1).astype(np.int64)
        px = np.clip(px, 0, slab.shape[1] - 1).astype(np.int64)
        win = Lp.ravel()[((py + r)[:, None] + dy.astype(np.int64)[None]) * lw + (px + r)[:, None] + dx.astype(np.int64)[None]]
        m = (win == lab_c[:, None]).astype(np.float32) * gw[None]
        sm = np.maximum(m.sum(1), 1e-9)
        mx, my = (m * dx).sum(1) / sm, (m * dy).sum(1) / sm
        ux, uy = dx[None] - mx[:, None], dy[None] - my[:, None]
        return 0.5 * np.arctan2(2 * (m * ux * uy).sum(1), (m * ux * ux).sum(1) - (m * uy * uy).sum(1)), (m > 0).sum(1)

    psi, n0 = tangent(ys, xs)
    # curvature: the turn of the tangent between windows r px ahead and behind, along the same stroke
    # (a staircase's steps average out over a window; a pixel-scale fit would read them as bends)
    ca, sa = np.cos(psi), np.sin(psi)
    pf, nf_ = tangent(np.round(ys + r * sa), np.round(xs + r * ca))
    pb, nb_ = tangent(np.round(ys - r * sa), np.round(xs - r * ca))
    turn = np.abs((pf - pb + np.pi / 2) % np.pi - np.pi / 2)
    kappa = turn / (2 * r)
    kappa[(n0 < 7) | (nf_ < 4) | (nb_ < 4)] = np.nan
    # width: coverage integrated along the normal, out to where the stroke ends on each side
    T = float(np.clip(1.6 * est_w + 3, 4, 40))
    tt = np.arange(-T, T + 0.125, 0.25, dtype=np.float32)
    ny, nx = np.cos(psi), -np.sin(psi)
    Y = (ys - 1)[:, None] + tt[None] * ny[:, None]
    X = (xs - 1)[:, None] + tt[None] * nx[:, None]
    vals = ndi.map_coordinates(cov, [Y.ravel(), X.ravel()], order=1, mode="constant", cval=0).reshape(Y.shape)
    c0 = tt.size // 2
    right, left = vals[:, c0:], vals[:, c0::-1]
    alive_r = np.cumprod(right >= 0.04, axis=1)
    alive_l = np.cumprod(left >= 0.04, axis=1)
    width = ((right * alive_r).sum(1) + (left * alive_l).sum(1) - vals[:, c0]) * 0.25
    pl = plen_img.flat[cidx]
    okw = vals[:, c0] > 0.3
    out.update({"width": width[okw], "kappa": kappa[okw], "stroke": lab_c[okw], "plen": pl[okw]})
    return out


def strokes(frames, samples=4000, seed=0, levels=None):
    """Stroke statistics of the ink (the rarer tone after an Otsu threshold), from its Zhang–Suen skeleton.
      line_likeness 0..1: do these numbers describe the image? (≥ 0.5: drawn lines; low: fills, photos, dots)
      width        {median, p10, p90} px: ink coverage integrated across the stroke (anti-aliasing counted)
      width_var    (p90 − p10) / median: uneven line weight, pressure
      curvature    {turn_deg_per_px median and p90, straight_share: share of length turning < 0.6°/px,
                    wobble: how unevenly the curved strokes bend (per-stroke spread / mean of the turn rate:
                    ≈ 0.3 arcs and circles, ≥ 0.6 wavy or tremulous lines; None when the strokes are straight)}
      density      skeleton px per 1000 px²; length (px); endpoints, junctions, strokes (chains between
                   junctions), dots (ink specks < 6 px)
      shading      tone spread inside the ink relative to ink–paper contrast (0 flat ink … > 0.2 shaded volumes)
      ink_share, polarity ('dark on light' / 'light on dark'), elongation (skeleton × width / ink area, 1 for
      lines), aspect (free length between ends / width): the line-likeness evidence
      levels       [paper, ink] tones the coverage was measured against. Pass `levels` to measure against
                   given tones (compare.py passes the reference's: a blur then keeps the width it had, as a
                   blur keeps the ink, instead of reading as a thicker line)"""
    fl = as_frames(frames)
    rng = np.random.default_rng(seed)
    per = max(400, samples // max(len(fl), 1))
    parts = [_stroke_frame(grey(f), rng, per, levels) for f in fl if min(grey(f).shape) >= 16]
    if not parts:
        return {"line_likeness": 0.0}
    area = sum(p["area"] for p in parts)
    ink_share = float(np.mean([p["ink_share"] for p in parts]))
    pol = parts[0]["polarity"]
    shades = [p["shading"] for p in parts if "shading" in p]
    lv = [p["levels"] for p in parts if "levels" in p]
    base = {"line_likeness": 0.0, "ink_share": _r(ink_share, 4), "polarity": pol,
            "dots": int(sum(p.get("dots", 0) for p in parts)), "shading": _r(np.mean(shades)) if shades else None,
            "levels": [_r(np.median([v[0] for v in lv])), _r(np.median([v[1] for v in lv]))] if lv else None}
    with_len = [p for p in parts if "length" in p]
    if not with_len:
        return base
    length = sum(p["length"] for p in with_len)
    ink_area = sum(p["ink_area"] for p in with_len)
    ends = sum(p["endpoints"] for p in with_len)
    W = np.concatenate([p.get("width", np.zeros(0)) for p in with_len])
    K = np.concatenate([p.get("kappa", np.zeros(0)) for p in with_len])
    SL = np.concatenate([p.get("stroke", np.zeros(0, np.int64)).astype(np.int64) + (i << 32) for i, p in enumerate(with_len)])
    PL = np.concatenate([p.get("plen", np.zeros(0)) for p in with_len])
    nf = len(with_len)
    base.update({"length": _r(length / nf, 0), "density": _r(1000 * length / area, 3),
                 "endpoints": int(round(ends / nf)),
                 "junctions": int(round(sum(p["junctions"] for p in with_len) / nf)),
                 "strokes": int(round(sum(p["strokes"] for p in with_len) / nf))})
    if W.size < 5:
        return base
    wmed = wquant(W, PL, 0.5)
    w10, w90 = wquant(W, PL, 0.1), wquant(W, PL, 0.9)
    kk = np.isfinite(K)
    turn = np.degrees(K[kk])
    straight = float(PL[kk][K[kk] < np.radians(0.6)].sum() / max(PL[kk].sum(), 1e-9)) if kk.any() else None
    wob = None
    if kk.sum() >= 12:                                 # per stroke: spread of the turn rate over its mean
        ids, inv, cnt = np.unique(SL[kk], return_inverse=True, return_counts=True)
        mean = np.bincount(inv, K[kk]) / cnt
        sd = np.sqrt(np.maximum(np.bincount(inv, K[kk] ** 2) / cnt - mean ** 2, 0))
        use = (cnt >= 6) & (mean >= np.radians(0.5))
        if use.any():
            wob = wquant(sd[use] / mean[use], cnt[use], 0.5)
    elong = length * wmed / max(ink_area, 1e-9)
    aspect = length / max(ends / 2, nf) / max(wmed, 0.5)
    s_el = float(np.clip((elong - 0.45) / 0.35, 0, 1) * np.clip((2.6 - elong) / 0.8, 0, 1))
    s_as = float(np.clip((aspect - 3) / 9, 0, 1))
    s_n = float(np.clip(length / nf / 200, 0, 1))
    s_ink = float(np.clip((0.55 - ink_share) / 0.2, 0, 1))
    s_dots = float(np.clip((np.mean([p.get("stroke_ink", 1.0) for p in with_len]) - 0.3) / 0.4, 0, 1))
    base.update({
        "line_likeness": _r(np.sqrt(s_el * s_as) * s_n * s_ink * s_dots),
        "width": {"median": _r(wmed, 2), "p10": _r(w10, 2), "p90": _r(w90, 2)},
        "width_var": _r((w90 - w10) / max(wmed, 1e-6), 2),
        "curvature": {"turn_deg_per_px": _r(np.median(turn), 2) if turn.size else None,
                      "turn_p90": _r(np.percentile(turn, 90), 2) if turn.size else None,
                      "straight_share": _r(straight), "wobble": _r(wob, 2)},
        "elongation": _r(elong, 2), "aspect": _r(aspect, 1), "samples": int(W.size)})
    return base


# ---------------------------------------------------------------- grain, pixel grid

def grain(frames, crop=1024):
    """The fine texture where the picture itself is flat: high-pass (image − blur σ 2) in the flattest 40 % of
    the image (ranked by the local spread of the σ 1.5-blurred image over σ 4; pixels whose gradient is clearly
    oriented are structure, not grain, and left out), centre crop ≤ 1024 px.
      amplitude  robust σ of that texture (1.48 × median |dev|: 0 clean … ~0.7 1-bit dither; a few sparse dots
                 on an empty ground do not count as grain)
      size_px    grain diameter from its autocorrelation (1 = per-pixel noise, 3 = clumps of ~3 px)
      flat_share the share measured"""
    amps, sizes, shares = [], [], []
    for f in as_frames(frames):
        g = grey(f)
        hh, ww = g.shape
        if min(hh, ww) < 24:
            continue
        y0, x0 = max(0, (hh - crop) // 2), max(0, (ww - crop) // 2)
        g = g[y0:y0 + crop, x0:x0 + crop]
        hp = g - ndi.gaussian_filter(g, 2.0)
        # structure around each pixel: the local spread of the image with the grain blurred away (a gradient test
        # would also pass the centres of lines, where the slope is zero but the picture is anything but flat)
        sm = ndi.gaussian_filter(g, 1.5)
        mu = ndi.gaussian_filter(sm, 4.0)
        gm = np.sqrt(np.maximum(ndi.gaussian_filter(sm * sm, 4.0) - mu * mu, 0))
        # grain is isotropic: where the gradient is clearly oriented, the texture is structure (lines, their tails)
        gx, gy = ndi.gaussian_filter(g, 1.0, order=(0, 1)), ndi.gaussian_filter(g, 1.0, order=(1, 0))
        j11, j22, j12 = (ndi.gaussian_filter(a, 2.5) for a in (gx * gx, gy * gy, gx * gy))
        tr = j11 + j22
        oriented = (np.sqrt((j11 - j22) ** 2 + 4 * j12 ** 2) > 0.5 * tr) & (np.sqrt(tr) > 0.01)
        gm[oriented] = np.inf
        gm[:4], gm[-4:], gm[:, :4], gm[:, -4:] = np.inf, np.inf, np.inf, np.inf
        flat = np.zeros(gm.size, bool)
        flat[np.argsort(gm.ravel(), kind="stable")[:int(0.4 * gm.size)]] = True
        flat = flat.reshape(gm.shape) & np.isfinite(gm)
        if flat.mean() < 0.02:
            continue
        hv = hp[flat]
        amps.append(float(1.4826 * np.median(np.abs(hv - np.median(hv)))))
        var = (hv ** 2).mean()
        ac = [1.0]
        for k in (1, 2, 3, 4):
            mx = flat[:, :-k] & flat[:, k:]
            my = flat[:-k] & flat[k:]
            num = (hp[:, :-k] * hp[:, k:])[mx].sum() + (hp[:-k] * hp[k:])[my].sum()
            ac.append(float(num / max((mx.sum() + my.sum()) * var, 1e-12)))
        lag = 4.0
        for k in range(1, 5):
            if ac[k] < 0.5:
                lag = k - 1 + (ac[k - 1] - 0.5) / max(ac[k - 1] - ac[k], 1e-6)
                break
        sizes.append(max(1.0, 2 * lag))
        shares.append(float(flat.mean()))
    if not amps:
        return {"amplitude": None, "size_px": None, "flat_share": 0.0}
    return {"amplitude": _r(np.median(amps), 4), "size_px": _r(np.median(sizes), 2), "flat_share": _r(np.mean(shares))}


def _grid_fit(cols, rows, kmax=16):
    """the art-pixel size k whose residues hold the colour changes: (k, phase [x, y], share, score) or None"""
    if cols.size < 20 or rows.size < 20 or np.unique(cols).size < 8 or np.unique(rows).size < 8:
        return None                                       # too few distinct edges to tell a grid
    fits = []
    for k in range(2, kmax + 1):
        hx, hy = np.bincount(cols % k, minlength=k), np.bincount(rows % k, minlength=k)
        sx, sy = hx.max() / cols.size, hy.max() / rows.size
        score = min((sx - 1 / k) / (1 - 1 / k), (sy - 1 / k) / (1 - 1 / k))   # 1 all on one residue, 0 as chance
        fits.append((k, [int(hx.argmax()), int(hy.argmax())], float(min(sx, sy)), float(score)))
    top = max(f[3] for f in fits)
    k, phase, share, score = max((f for f in fits if f[3] >= 0.9 * top), key=lambda f: f[0])   # 4 beats 2 on a 4-grid
    return k, phase, share, score


def pixel_grid(frames, kmax=16, tiles=4):
    """Drawn pixels scaled up (art pixels k screen pixels wide): the colour changes along rows and columns land on
    one residue mod k (all of them at the true k, about 1/k at any other k).
      size     the art-pixel size (1 = no grid), phase [x, y] = the residue where art pixels start (screen px)
      share    the share of changes on that residue; score (share − 1/k)/(1 − 1/k): 1 a clean grid, 0 chance
      regions  when the picture mixes grids or phases (sprites placed off-grid): per tile of a 4 × 4 split,
               [{rect: [x0, y0, x1, y1], size, phase, share}] (tiles with too few edges are left out)
    tools/pixelgrid.py prints the art pixels as ASCII with run lengths and sprite crops."""
    f = rgb(as_frames(frames)[0])
    u8 = np.round(f * 255).astype(np.int16)
    chx = np.abs(np.diff(u8, axis=1)).max(-1) > 24        # change between column x and x+1 → at x+1
    chy = np.abs(np.diff(u8, axis=0)).max(-1) > 24
    yx, xx = np.nonzero(chx)
    yy, xy = np.nonzero(chy)
    fit = _grid_fit(xx + 1, yy + 1, kmax)
    hh, ww = chy.shape[0] + 1, chx.shape[1] + 1
    regions = []
    for i in range(tiles):
        for j in range(tiles):
            y0, y1, x0, x1 = i * hh // tiles, (i + 1) * hh // tiles, j * ww // tiles, (j + 1) * ww // tiles
            mx = (yx >= y0) & (yx < y1) & (xx >= x0) & (xx < x1)
            my = (yy >= y0) & (yy < y1) & (xy >= x0) & (xy < x1)
            ft = _grid_fit(xx[mx] + 1, yy[my] + 1, kmax)
            if ft and ft[3] >= 0.6:
                regions.append({"rect": [x0, y0, x1, y1], "size": ft[0], "phase": ft[1], "share": _r(ft[2])})
    if fit and fit[3] >= 0.6:
        k, phase, share, score = fit
    elif len(regions) >= 3:                               # no one grid fits the whole: the tiles' common size, when at least
        sizes = np.bincount([r["size"] for r in regions])   # three tiles show a grid (one or two is chance: a grainy blurred
        k, phase, share, score = int(sizes.argmax()), None, None, None   # field read as a 2-px grid, arena-4000934)
    else:
        return {"size": 1, "phase": None, "share": _r(fit[2]) if fit else None, "score": _r(fit[3]) if fit else None, "regions": []}
    mixed = len({(r["size"], tuple(r["phase"])) for r in regions}) > 1
    return {"size": int(k), "phase": phase, "share": _r(share), "score": _r(score), "regions": regions if mixed else []}


def screen(frames, crop=1024, min_period=1.8, max_period=64.0):
    """A regular screen (halftone dots, line screens, ordered dither, scanlines): the strongest peaks of the power
    spectrum (Hann-windowed, centre crop ≤ 1024 px) between periods of 1.8 and 64 px. None when no peak stands
    out (grain, stipple and error diffusion have no screen).
      period   px of the strongest peak            angles  the peaks at that period (deg on screen, the direction
      power    its share of the fine power                 the pattern repeats in; a dot screen has two, 90° apart)
      peaks    up to 6 [{period, angle, power}]
      cell, cell_angle, cell_from  the dot cell (post.halftone cell / angle): the period at the peak angle when
               those peaks are the fundamentals (a weaker pair at period / √2 sits 45° off); period × √2 at
               angle + 45° when they are the diagonals (a weaker pair at period × √2: dots near 50 % ink)"""
    g = grey(as_frames(frames)[0])
    hh, ww = g.shape
    if min(hh, ww) < 32:
        return None
    y0, x0 = max(0, (hh - crop) // 2), max(0, (ww - crop) // 2)
    g = g[y0:y0 + crop, x0:x0 + crop]
    hh, ww = g.shape
    win = np.outer(np.hanning(hh), np.hanning(ww))
    P = np.abs(np.fft.fftshift(np.fft.fft2((g - g.mean()) * win))) ** 2
    fy = (np.arange(hh) - hh // 2)[:, None] / hh
    fx = (np.arange(ww) - ww // 2)[None, :] / ww
    fr = np.hypot(fx, fy)
    band = (fr >= 1 / max_period) & (fr <= 1 / min_period)
    half = (fy > 0) | ((fy == 0) & (fx > 0))              # one of each conjugate pair
    total = P[band].sum()
    if total <= 1e-12:
        return None
    Pm = ndi.maximum_filter(P, size=3)
    cand = np.argwhere(band & half & (P >= Pm))
    if cand.size == 0:
        return None
    pw = np.array([P[max(r - 1, 0):r + 2, max(c - 1, 0):c + 2].sum() for r, c in cand]) / total
    order = np.argsort(-pw)[:12]
    med = float(np.median(P[band]))
    ring_w = 1.5 / min(hh, ww)
    peaks = []
    for o in order:
        r, c = cand[o]
        if pw[o] < 0.008 or P[r, c] < 10 * med or len(peaks) == 6:
            continue
        if 1 / fr[r, c] > 0.9 * max_period:                # at the band's coarse edge: picture content, not a screen
            continue
        ring = band & (np.abs(fr - fr[r, c]) <= ring_w)     # a screen is a few sharp points on its frequency ring
        if P[r, c] < 25 * float(np.median(P[ring])):
            continue
        # … and stands above its own direction's spectrum at ±30 % radius (a bar's or border's sinc lobes do not)
        ks = np.concatenate([np.linspace(0.6, 0.8, 5), np.linspace(1.2, 1.4, 5)])
        rr = np.clip(np.round(hh // 2 + (r - hh // 2) * ks).astype(int), 0, hh - 1)
        cc = np.clip(np.round(ww // 2 + (c - ww // 2) * ks).astype(int), 0, ww - 1)
        if P[r, c] < 8 * float(np.median(P[rr, cc])):
            continue
        ang = np.degrees(np.arctan2(-fy[r, 0], fx[0, c]))
        ang = (ang + 90) % 180 - 90
        peaks.append({"period": _r(1 / fr[r, c], 2), "angle": _r(ang, 1), "power": _r(pw[o])})
    if not peaks or peaks[0]["power"] < 0.03:
        return None
    top = peaks[0]
    near = lambda p, q: abs(p - q) <= 0.1 * q
    angles = sorted(p["angle"] for p in peaks if near(p["period"], top["period"]))
    diagonal = any(near(p["period"], top["period"] * np.sqrt(2)) for p in peaks[1:])
    cell = top["period"] * (np.sqrt(2) if diagonal else 1)
    cell_angle = (top["angle"] + (45 if diagonal else 0) + 90) % 180 - 90
    if len(angles) >= 2:                                  # a square cell: its two axes are one lattice, angle mod 90°
        cell_angle = (cell_angle + 45) % 90 - 45
    return {"period": top["period"], "angles": angles, "power": top["power"], "peaks": peaks,
            "cell": _r(cell, 2), "cell_angle": _r(cell_angle, 1), "cell_from": "diagonal" if diagonal else "fundamental"}


def gradient_stops(frames, n=8, samples=65536, seed=0):
    """The picture as a ramp, darkest first: its luma range (p1 … p99) cut into 8 equal bands, each band's mean
    colour at the band's mean luma; bands holding < 0.2 % of the pixels are left out (a 1-bit image gives 2 stops).
    The luma is gradientMap's (Rec. 709 of linear light, after the sRGB curve) and colours are averaged in linear
    light, so ["gradientMap", { "stops": <this> }] on a grey version of the scene gives back the reference's tones."""
    px = np.concatenate([rgb(f).reshape(-1, 3) for f in as_frames(frames)])
    if px.shape[0] > samples:
        px = px[np.sort(np.random.default_rng(seed).choice(px.shape[0], samples, replace=False))]
    lin = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
    y = lin @ LUMA
    l = np.where(y <= 0.0031308, 12.92 * y, 1.055 * np.power(np.maximum(y, 0), 1 / 2.4) - 0.055)
    lo, hi = np.percentile(l, [1, 99])
    if hi - lo < 1e-3:
        lo, hi = float(l.min()), float(l.max()) + 1e-3
    band = np.clip(((l - lo) / (hi - lo) * n).astype(int), 0, n - 1)
    out = []
    for b in range(n):
        sel = band == b
        if sel.mean() < 0.002:
            continue
        c = lin[sel].mean(0)
        c = np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)
        out.append([_r(l[sel].mean(), 3), _hex(c)])
    return out


# ---------------------------------------------------------------- motion

def _polar(g, cx, cy, nr=48, nt=720):
    """the frame resampled on rings about (cx, cy): nr radii × nt angles (bilinear), rows weighted by radius"""
    h, w = g.shape
    rmax = max(np.hypot(cx, cy), np.hypot(w - cx, cy), np.hypot(cx, h - cy), np.hypot(w - cx, h - cy))
    radii = np.linspace(2.0, rmax, nr)
    th = np.arange(nt) * (2 * np.pi / nt)
    X = cx + radii[:, None] * np.cos(th)[None]
    Y = cy + radii[:, None] * np.sin(th)[None]
    P = ndi.map_coordinates(g, [Y.ravel(), X.ravel()], order=1, mode="constant", cval=float(g.mean())).reshape(nr, nt)
    return P - P.mean(1, keepdims=True), radii


def motion_pairs(frames_g, cx, cy):
    """per consecutive pair: rigid rotation (deg, + = clockwise on screen) and translation (px) that best explain
    the change. Translation: phase correlation of the frames. Rotation: correlation along the angle of the frames
    (lightly blurred, so the pixel grid's staircases, which do not turn, carry no weight) resampled on rings about
    (cx, cy), outer rings weighted more; of near-equal peaks (symmetric patterns) the smallest turn wins, refined
    below the 0.5° bins."""
    out = []
    nt = 720
    for a, b in zip(frames_g[:-1], frames_g[1:]):
        F = np.fft.fft2(a - a.mean()) * np.conj(np.fft.fft2(b - b.mean()))
        cc = np.fft.ifft2(F / (np.abs(F) + 1e-9)).real
        py, px = np.unravel_index(np.argmax(cc), cc.shape)
        h, w = a.shape; dx = px if px <= w / 2 else px - w; dy = py if py <= h / 2 else py - h
        rot = None
        if a.std() > 1e-4 and b.std() > 1e-4:
            A, radii = _polar(ndi.gaussian_filter(a, 0.7), cx, cy, nt=nt)
            B, _ = _polar(ndi.gaussian_filter(b, 0.7), cx, cy, nt=nt)
            c = np.fft.irfft((np.fft.rfft(A, axis=1) * np.conj(np.fft.rfft(B, axis=1)) * radii[:, None]).sum(0), n=nt)
            ks = np.flatnonzero((c >= np.roll(c, 1)) & (c >= np.roll(c, -1)) & (c >= 0.9 * c.max()))
            k = int(ks[np.argmin(np.minimum(ks, nt - ks))])
            c0, c1, c2 = c[k - 1], c[k], c[(k + 1) % nt]
            sub = 0.5 * (c0 - c2) / (c0 - 2 * c1 + c2) if abs(c0 - 2 * c1 + c2) > 1e-12 else 0.0
            kk = k + float(np.clip(sub, -0.5, 0.5))
            if kk > nt / 2:
                kk -= nt
            rot = -kk * 360.0 / nt
        out.append({"dx": int(-dx), "dy": int(-dy), "rot_deg": None if rot is None else round(float(rot), 2), "change": round(float(np.abs(a - b).mean()), 4)})
    return out


def _block_flow(a, b, grid=4):
    """local shifts of a grid × grid set of blocks (phase correlation, Hann window): [(dx, dy, x, y)]"""
    h, w = a.shape
    bh, bw = h // grid, w // grid
    if min(bh, bw) < 24:
        return []
    win = np.outer(np.hanning(bh), np.hanning(bw))
    out = []
    for i in range(grid):
        for j in range(grid):
            A = a[i * bh:(i + 1) * bh, j * bw:(j + 1) * bw]
            B = b[i * bh:(i + 1) * bh, j * bw:(j + 1) * bw]
            if A.std() < 0.02:
                continue
            R = np.fft.fft2((A - A.mean()) * win) * np.conj(np.fft.fft2((B - B.mean()) * win))
            cc = np.fft.ifft2(R / (np.abs(R) + 1e-9)).real
            py, px = np.unravel_index(np.argmax(cc), cc.shape)
            dy = py if py <= bh // 2 else py - bh
            dx = px if px <= bw // 2 else px - bw
            if max(abs(dx), abs(dy)) <= min(bh, bw) // 4:
                out.append((-dx, -dy, (j + 0.5) * bw, (i + 0.5) * bh))
    return out


def motion_type(frames_g, pairs=None, cx=None, cy=None, step=1.0):
    """still | rotate | translate | pulse | flicker | flow, from the per-pair measures plus three cheap series:
    lag-2 change (continuous motion changes more over two frames than one; flicker does not), the foreground
    share per frame (pulse: it breathes), and block shifts (flow: local motion no rigid move explains).
    `step` = source frames per listed frame (analyze.py subsamples long gifs); rates are per source frame."""
    n = len(frames_g)
    if n < 2:
        return {"label": "still"}
    h, w = frames_g[0].shape
    if cx is None:
        cx, cy = w / 2, h / 2
    if pairs is None:
        pairs = motion_pairs(frames_g, cx, cy)
    change = float(np.mean([p["change"] for p in pairs]))
    rots = np.array([p["rot_deg"] for p in pairs if p["rot_deg"] is not None], np.float64)
    rot_med = float(np.median(rots)) if rots.size else 0.0
    rot_cons = float(((np.sign(rots) == np.sign(rot_med)) & (np.abs(rots) >= 0.25)).mean()) if rots.size and rot_med else 0.0
    sh = np.array([[p["dx"], p["dy"]] for p in pairs], np.float64)
    sh_med = np.median(sh, 0)
    sh_cons = float(((np.abs(sh - sh_med).max(1) <= 1) & (np.abs(sh).max(1) >= 1)).mean()) if np.abs(sh_med).max() >= 0.75 else 0.0
    d1 = np.mean([np.abs(a - b).mean() for a, b in zip(frames_g[:-1], frames_g[1:])])
    lag2 = float(np.mean([np.abs(a - b).mean() for a, b in zip(frames_g[:-2], frames_g[2:])]) / max(d1, 1e-9)) if n >= 3 else None
    t = otsu(frames_g[0])
    fg = np.array([(f >= t).mean() for f in frames_g])
    if fg.mean() > 0.5:
        fg = 1 - fg
    amp = float((fg.max() - fg.min()) / max(fg.mean(), 1e-3))
    df = np.diff(fg)
    smooth = float(1 - np.abs(np.diff(df)).mean() / (2 * np.abs(df).mean() + 1e-9)) if df.size > 2 else 0.0
    df = df[np.abs(df) > 1e-4]
    reversals = int((np.sign(df[1:]) != np.sign(df[:-1])).sum()) if df.size > 1 else 0
    flows, radial = [], []
    for a, b in list(zip(frames_g[:-1], frames_g[1:]))[:6]:
        fb = _block_flow(a, b)
        flows += fb
        # breathing: block shifts all pointing out from the centre (or all in)
        rs = [np.sign((dx * (x - cx) + dy * (y - cy))) for dx, dy, x, y in fb if np.hypot(dx, dy) >= 1 and np.hypot(x - cx, y - cy) > 0.1 * min(h, w)]
        if len(rs) >= 4:
            radial.append(abs(sum(rs)) / len(rs))
    fv = np.array([f[:2] for f in flows], np.float64) if flows else np.zeros((0, 2))
    flow_px = float(np.median(np.hypot(fv[:, 0], fv[:, 1]))) if len(fv) else 0.0
    breathe = float(np.mean(radial)) if radial else 0.0
    if change < 0.002:
        label = "still"
    elif sh_cons >= 0.6:                       # first: a scroll also reads as a small turn on rings; a spin never scrolls
        label = "translate"
    elif abs(rot_med) >= 0.4 and rot_cons >= 0.6:
        label = "rotate"
    elif (amp >= 0.15 and reversals >= 1 and smooth >= 0.5) or (breathe >= 0.7 and flow_px >= 0.75):
        label = "pulse"
    elif lag2 is not None and lag2 < 1.15 and change >= 0.01:
        label = "flicker"
    else:
        label = "flow"
    return {"label": label, "change": _r(change, 4), "rot_deg_per_frame": _r(rot_med / step, 2), "rot_consistency": _r(rot_cons, 2),
            "shift_px_per_frame": [_r(sh_med[0] / step, 2), _r(sh_med[1] / step, 2)], "shift_consistency": _r(sh_cons, 2),
            "lag2_ratio": _r(lag2, 2), "pulse_amp": _r(amp), "pulse_smooth": _r(smooth, 2), "pulse_reversals": reversals,
            "breathe": _r(breathe, 2), "flow_px": _r(flow_px / step, 2), "frame_step": _r(step, 2)}


# ---------------------------------------------------------------- convergence: fans, starbursts, perspective

def _ring_rays(g, px, py, r, a0, a1):
    """how many separate runs of ink an arc of radius r about (px, py) cuts between screen angles a0..a1 (deg)"""
    n = int(max(64, 4 * r * np.radians(max(a1 - a0, 1.0))))
    a = np.radians(np.linspace(a0, a1, n))
    xs, ys = px + r * np.cos(a), py - r * np.sin(a)
    ok = (xs >= 0) & (ys >= 0) & (xs <= g.shape[1] - 1) & (ys <= g.shape[0] - 1)
    if ok.sum() < 16:
        return 0
    v = ndi.map_coordinates(g, [ys[ok], xs[ok]], order=1)
    lo, hi = np.percentile(v, 2), np.percentile(v, 98)
    if hi - lo < 0.04:
        return 0
    mid = (lo + hi) / 2
    ink = v < mid if np.median(v) > mid else v > mid            # most of the arc is paper: ink is the minority side
    return int(np.count_nonzero(ink[1:] & ~ink[:-1]) + (1 if ink[0] else 0))


def convergence(frames, work=512, max_points=3, seed=0):
    """Where many straight lines meet: the origin of a fan of rays (a graphic score, a starburst, perspective lines).
    Every straight, coherent line pixel votes along its own line; a point where lines of many directions cross wins
    (parallel lines and rings vote along ridges of one direction and score nothing).
      points  up to three, strongest first: {x, y (px), share (of the straight-line evidence passing through it),
              rays (separate rays an arc about the point cuts, at the radius where the most are apart),
              span [a0, a1] (screen degrees, 0 = right, counter-clockwise, a0 < a1, a1 may pass 360; [0, 360] for
              a full starburst),
              reach {p50, p90, max} (px from the point to where its rays end, per 2° of angle)}
      None when nothing converges (parallel lines, rings, curves, noise). Measured on the first frame."""
    g0 = grey(as_frames(frames)[0])
    if min(g0.shape) < 32:
        return None
    theta, w, coh, energy, kappa, f = _orient_field(g0, work)
    hh, ww = theta.shape
    # a floor relative to the strongest lines (not a top share: crowded cores would win and the lone tips drop out)
    straight = (coh > 0.6) & (kappa < 0.02) & (w > 0.15 * np.percentile(w, 99.5)) & (w > 1e-6)
    ys, xs = np.nonzero(straight)
    if len(xs) < 50:
        return None
    if len(xs) > 6000:
        pick = np.random.default_rng(seed).choice(len(xs), 6000, replace=False)
        ys, xs = ys[pick], xs[pick]
    ys, xs = ys.astype(np.float64), xs.astype(np.float64)
    th = theta[ys.astype(int), xs.astype(int)].astype(np.float64)
    wt = w[ys.astype(int), xs.astype(int)].astype(np.float64)
    dx, dy = np.cos(th), np.sin(th)
    c2, s2 = wt * np.cos(2 * th), wt * np.sin(2 * th)
    size = hh * ww
    A, Cc, Ss = np.zeros(size), np.zeros(size), np.zeros(size)
    T = int(np.hypot(hh, ww))
    ts = [t for t in range(-T, T + 1) if abs(t) >= 3]
    for k in range(0, len(ts), 48):                                     # batches of steps: one bincount each
        idx, ww_, cc_, ss_ = [], [], [], []
        for t in ts[k:k + 48]:
            X, Y = np.rint(xs + t * dx).astype(int), np.rint(ys + t * dy).astype(int)
            ok = (X >= 0) & (Y >= 0) & (X < ww) & (Y < hh)
            if ok.any():
                idx.append(Y[ok] * ww + X[ok]); ww_.append(wt[ok]); cc_.append(c2[ok]); ss_.append(s2[ok])
        if idx:
            i = np.concatenate(idx)
            A += np.bincount(i, np.concatenate(ww_), size)
            Cc += np.bincount(i, np.concatenate(cc_), size)
            Ss += np.bincount(i, np.concatenate(ss_), size)
    A, Cc, Ss = (ndi.gaussian_filter(a.reshape(hh, ww), 1.5) for a in (A, Cc, Ss))
    score = A * (1 - np.hypot(Cc, Ss) / (A + 1e-12))
    peaks = (score == ndi.maximum_filter(score, size=9)) & (score > 0.02 * score.max())
    py_, px_ = np.nonzero(peaks)
    order = np.argsort(-score[py_, px_])[:12]
    total, used, points = wt.sum(), np.zeros(len(xs), bool), []
    for j in order:
        if len(points) >= max_points:
            break
        px0, py0 = float(px_[j]), float(py_[j])
        near_ = (np.abs((px0 - xs) * dy - (py0 - ys) * dx) < 2.0) & ~used
        if wt[near_].sum() < 0.15 * total:
            continue
        # refine: the weighted least-squares meeting point of the lines that pass near the peak
        nx, ny, wn = -dy[near_], dx[near_], wt[near_]
        cv = nx * xs[near_] + ny * ys[near_]
        M2 = np.array([[np.sum(wn * nx * nx), np.sum(wn * nx * ny)], [np.sum(wn * nx * ny), np.sum(wn * ny * ny)]])
        rx, ry = (np.linalg.solve(M2, [np.sum(wn * nx * cv), np.sum(wn * ny * cv)]) if np.linalg.cond(M2) < 1e6 else (px0, py0))
        near_ = (np.abs((rx - xs) * dy - (ry - ys) * dx) < 2.0) & ~used
        dist = np.hypot(xs[near_] - rx, ys[near_] - ry)
        far = dist > max(8.0, 0.2 * np.median(dist))                   # near the point a pixel's angle is noise
        ang = np.sort(np.degrees(np.arctan2(-(ys[near_][far] - ry), xs[near_][far] - rx)) % 360)
        if len(ang) < 20:
            continue
        gaps = np.diff(np.concatenate([ang, ang[:1] + 360]))
        g = int(np.argmax(gaps))
        if gaps[g] < 30:
            a0, a1 = 0.0, 360.0
        else:
            a0 = float(ang[(g + 1) % len(ang)])
            un = (ang - a0) % 360 + a0                                   # unwrapped from the fan's first edge
            a0, a1 = float(np.percentile(un, 1)), float(np.percentile(un, 99))
        if a1 - a0 < 15:                                    # one line, or a bundle of parallels
            continue
        used |= near_
        rel = (np.degrees(np.arctan2(-(ys[near_] - ry), xs[near_] - rx)) - a0) % 360
        reach = ndi.maximum(dist * f, np.floor(rel / 2).astype(int), np.unique(np.floor(rel / 2).astype(int)))
        reach = np.asarray(reach, np.float64)
        p50 = float(np.median(reach)) if len(reach) else 0.0
        X0, Y0 = rx * f, ry * f
        rays = max(_ring_rays(g0, X0, Y0, r, a0, a1) for r in [max(12.0, k * p50) for k in (0.35, 0.55, 0.75)])
        if rays < 5:                                        # a corner or a cross, not a fan
            used &= ~near_
            continue
        points.append({"x": _r(X0, 1), "y": _r(Y0, 1), "share": _r(wn.sum() / total), "rays": int(rays),
                       "span": [_r(a0, 1), _r(a1, 1)],
                       "reach": {"p50": _r(p50, 1), "p90": _r(np.percentile(reach, 90), 1), "max": _r(reach.max(), 1)}})
    return {"points": points} if points else None


# ---------------------------------------------------------------- staves: five-line combs in a score

def _line_peaks(p, floor=0.04):
    """local maxima of a profile at or above floor, sub-pixel (a parabola through three rows): (positions in rows, heights)"""
    y = np.flatnonzero((p[1:-1] >= p[:-2]) & (p[1:-1] > p[2:]) & (p[1:-1] >= floor)) + 1
    a, b, c = p[y - 1], p[y], p[y + 1]
    den = a - 2 * b + c
    off = np.where(den < -1e-9, 0.5 * (a - c) / np.where(den < -1e-9, den, -1.0), 0.0)
    return y + np.clip(off, -0.5, 0.5), b


def _spacings(profiles, smax):
    """a page's candidate staff spacings: the commonest distances between neighbouring line peaks in its column profiles (a
    histogram in 0.05 px bins, smoothed); every mode with a twentieth of the strongest's weight, strongest first, at most
    six (a lone small staff beside full systems counts; the comb test throws out what is not a staff)"""
    d_all, w_all = [], []
    for p in profiles:
        pos, ht = _line_peaks(p)
        if len(pos) < 2:
            continue
        d = np.diff(pos)
        k = (d >= 1.5) & (d <= smax)
        d_all.append(d[k])
        w_all.append(np.minimum(ht[:-1], ht[1:])[k])
    if not d_all or not sum(len(d) for d in d_all):
        return []
    d, w = np.concatenate(d_all), np.concatenate(w_all)
    bins = np.arange(1.5, smax + 0.1, 0.05)
    h = ndi.gaussian_filter1d(np.histogram(d, bins=bins, weights=w)[0].astype(float), 2)
    mid = (bins[:-1] + bins[1:]) / 2
    pk = np.flatnonzero((h[1:-1] >= h[:-2]) & (h[1:-1] > h[2:])) + 1
    out = []
    for i in pk[np.argsort(-h[pk])]:
        s = float(mid[i])
        if h[i] >= h.max() / 20 and all(abs(s - t) > 0.15 * s for t in out):
            out.append(s)
    return out[:6]


def _combs_in(p, s, floor):
    """five-line combs in one column profile at spacing s (±4 %): the comb score (the mean of the five lines minus the mean of
    the six gaps around and between them) at tops 0.5 px apart, its peaks above floor where every line stands above the gaps
    and no sixth line follows at the same spacing (ruled paper, hatching): [(top in pixel-centre coordinates, s, score)]"""
    n = len(p)
    rows = np.arange(n)
    q = lambda y: np.interp(y - 0.5, rows, p, left=0.0, right=0.0)
    best = None
    for sk in (0.96 * s, s, 1.04 * s):
        tops = np.arange(0.5, n - 4 * sk - 0.5, 0.5)
        if not len(tops):
            continue
        L = np.array([q(tops + k * sk) for k in range(5)])
        G = np.array([q(tops + (k - 0.5) * sk) for k in range(6)]).mean(axis=0)
        score = L.mean(axis=0) - G
        # a sixth line anywhere within a quarter space of where it would be (a stretched comb steps off ruled lines)
        sixth = np.max([np.maximum(q(tops - sk + d * sk), q(tops + 5 * sk + d * sk)) for d in (-0.25, -0.125, 0.0, 0.125, 0.25)], axis=0)
        ok = (L.min(axis=0) - G >= 0.35 * score) & (sixth - G < 0.5 * score)
        score = np.where(ok, score, 0.0)
        if best is None:
            best = (tops, score, np.full(len(tops), sk))
        else:                                            # the spacing that scores best at each top
            m = min(len(best[0]), len(tops))
            take = score[:m] > best[1][:m]
            best = (best[0][:m], np.where(take, score[:m], best[1][:m]), np.where(take, sk, best[2][:m]))
    if best is None:
        return []
    tops, score, sks = best
    i = np.flatnonzero((score[1:-1] >= score[:-2]) & (score[1:-1] > score[2:]) & (score[1:-1] >= floor)) + 1
    out = []
    for j in i[np.argsort(-score[i])]:
        a, b, c = score[j - 1], score[j], score[j + 1]
        den = a - 2 * b + c
        top = float(tops[j] + (0.25 * (a - c) / den if den < -1e-9 else 0.0))
        if all(abs(top - o[0]) >= 2 * s for o in out):
            out.append((top, float(sks[j]), float(b)))
    return out


def staves(frames, smax=40.0, window=25, step=4):
    """Five-line staves in a score: combs of five equally spaced horizontal lines (exactly five: ruled paper is not a staff),
    found column by column with a matched filter, chained along x into staves, joined into systems where bar lines cross the
    gap between them, with those bar lines. In the vocabulary of the strokes generators `staff` and `notes` (rect: x and the
    first staff's top line, the staff length, down to the last staff's bottom line; positions are pixel centres, a line on
    pixel row 56 is at 56.5):
      systems  [{rect: [x, y, w, h], staves, lines: 5, spacing (px between lines), bars: [x…] (bar lines through the
               system, its ends included where drawn), tops: [each staff's top line, at the staff's middle], pitch_err (px
               the tops stray from equal steps), drift (px the lines fall (+) or climb (−) from the left end to the right),
               ink (the lines' darkness, 0 paper … 1 black)}]
      count, spacing (median), drift (median)
    Read on the first frame; notes, beams, text and lines crossing the staves are tolerated (a median and a mean over a window
    along each line, every line checked). None when there are no staves."""
    g0 = grey(as_frames(frames)[0]).astype(np.float32)
    H, W = g0.shape
    if H < 12 or W < 2 * window:
        return None
    paper = float(np.median(g0))
    D = np.clip(paper - g0, 0, None) if paper >= 0.5 else np.clip(g0 - paper, 0, None)   # ink darkness above the paper
    half = window // 2
    xs_all = list(range(half, W - half, step))
    med = np.stack([np.median(D[:, x - half:x + half + 1], axis=1) for x in xs_all])
    avg = np.stack([D[:, x - half:x + half + 1].mean(axis=1) for x in xs_all])
    spac = _spacings(med, smax)
    if not spac:
        return None
    # 1. combs per sampled column (the median survives notes and beams, the mean dense crossing lines: both are read)
    cols = []
    for ci, x in enumerate(xs_all):
        cands = []
        for prof in (med[ci], avg[ci]):
            noise = float(np.median(np.abs(prof - np.median(prof))))
            for s in spac:
                cands += _combs_in(prof, s, max(0.02, 6 * noise))
        cands.sort(key=lambda c: -c[2])
        kept = []
        for c in cands:
            if all(abs(c[0] - k[0]) >= 2 * c[1] for k in kept):
                kept.append(c)
        cols += [(x, top, s, sc) for top, s, sc in kept]
    if not cols:
        return None
    # 2. chained along x: a track follows a staff's top line as it drifts
    tracks = []
    for x, top, s, sc in sorted(cols):
        best = None
        for t in tracks:
            if 0 < x - t["x"][-1] <= 8 * window and abs(top - t["top"][-1]) <= max(1.5, 0.35 * s) and abs(s - np.median(t["s"])) <= max(0.3, 0.1 * s):
                if best is None or abs(top - t["top"][-1]) < abs(top - best["top"][-1]):
                    best = t
        if best is None:
            best = {"x": [], "top": [], "s": []}
            tracks.append(best)
        best["x"].append(x)
        best["top"].append(top)
        best["s"].append(s)

    # 3. a track's staff: it runs out from its samples, following the measured top (a scan steps a row at a time as it
    # drifts), until a stretch where its line rows are paper (at most one of five inked, 2 spaces + 2 px long): notes,
    # beams and crossing lines keep a staff whole, the paper between systems side by side splits it. Fragments of one staff
    # merge; the top fitted as a straight line gives the reported top and the drift
    def line_rows(top, s):
        return [int(np.floor(top + k * s)) for k in range(5)]

    pieces = []
    for t in tracks:
        if len(t["x"]) < 2:
            continue
        xs, tops = np.array(t["x"], float), np.array(t["top"], float)
        s = float(np.median(t["s"]))
        lv = [D[line_rows(tp, s), int(x)] for x, tp in zip(xs, tops) if 0 <= line_rows(tp, s)[0] and line_rows(tp, s)[-1] < H]
        level = float(np.median(lv)) if lv else 0.0
        if level <= 0:
            continue
        state = np.zeros(W, int)                            # 1 the lines are there, -1 paper, 0 unsure
        clear = np.zeros(W, bool)                           # the lines stand clear of their gaps (not ink laid over everything)
        for x in range(W):
            ly = line_rows(float(np.interp(x, xs, tops)), s)
            if ly[0] < 0 or ly[-1] >= H:
                state[x] = -1
                continue
            n = int((D[ly, x] >= 0.5 * level).sum())
            state[x] = 1 if n >= 3 else -1 if n <= 1 else 0
            gy = [int(np.floor(float(np.interp(x, xs, tops)) + (k + 0.5) * s)) for k in range(4)]
            clear[x] = n >= 3 and int((D[gy, x] >= 0.5 * level).sum()) <= 1
        split = int(max(6, 2 * s + 2))
        # past its first and last comb a staff goes on only where its lines stand clear (a fan's rays ink lines and gaps
        # alike), then takes in the bar line it ends on
        lo, hi = int(xs.min()), int(xs.max())
        while lo > 0 and clear[max(0, lo - split):lo].any():
            lo -= 1
        while hi < W - 1 and clear[hi + 1:hi + 1 + split].any():
            hi += 1
        for _ in range(3):
            if lo > 0 and state[lo - 1] == 1:
                lo -= 1
            if hi < W - 1 and state[hi + 1] == 1:
                hi += 1
        # inside, a paper stretch that long splits it too
        cut, run = [lo], 0
        for x in range(lo, hi + 1):
            run = run + 1 if state[x] == -1 else 0
            if run == split:
                cut += [x - split, x + 1]
        cut.append(hi)
        for a_, b_ in zip(cut[::2], cut[1::2]):
            on = np.flatnonzero(state[a_:b_ + 1] == 1)
            if not len(on):
                continue
            x0, x1 = a_ + int(on[0]), a_ + int(on[-1])
            inside = (xs >= x0 - step) & (xs <= x1 + step)
            if x1 - x0 + 1 >= max(24, 8 * s) and inside.sum() >= 1:
                pieces.append({"x0": x0, "x1": x1, "s": s, "xs": xs[inside], "tops": tops[inside], "lvl": level})
    # fragments of one staff (two tracks over it) overlap or touch: merge them
    pieces.sort(key=lambda f: f["x0"])
    merged = []
    for f in pieces:
        m = next((k for k in merged if abs(k["s"] - f["s"]) <= max(0.3, 0.1 * f["s"]) and f["x0"] <= k["x1"] + 2
                  and abs(np.interp(f["x0"], k["xs"], k["tops"]) - np.interp(f["x0"], f["xs"], f["tops"])) <= max(1.5, 0.35 * f["s"])), None)
        if m is None:
            merged.append(dict(f))
            continue
        m["x1"] = max(m["x1"], f["x1"])
        order = np.argsort(np.concatenate([m["xs"], f["xs"]]), kind="stable")
        m["xs"], m["tops"] = np.concatenate([m["xs"], f["xs"]])[order], np.concatenate([m["tops"], f["tops"]])[order]
        m["lvl"] = max(m["lvl"], f["lvl"])
    found = []
    for f in merged:
        fx, ft = f["xs"], f["tops"]
        b, a = np.polyfit(fx, ft, 1) if len(fx) >= 2 and np.ptp(fx) > 0 else (0.0, float(ft.mean()))
        # staff lines run level (a scan tilts a degree at most); rays of a fan that meet at a shallow angle make combs that slope
        if abs(b) > 0.02:
            continue
        found.append({**f, "x0": f["x0"] + 0.5, "x1": f["x1"] + 0.5, "top": float(a + b * (f["x0"] + f["x1"] + 1) / 2), "b": float(b)})
    # combs that overlap a staff a line or two off (notation beside it) give way to the one more columns found
    found.sort(key=lambda f: -len(f["xs"]))
    keep = []
    for f in found:
        if not any(abs(k["top"] - f["top"]) < 5 * f["s"] and min(k["x1"], f["x1"]) - max(k["x0"], f["x0"]) > 0.3 * min(k["x1"] - k["x0"], f["x1"] - f["x0"]) for k in keep):
            keep.append(f)
    found = keep
    if not found:
        return None
    found.sort(key=lambda f: (f["top"], f["x0"]))

    # 4. bar lines: columns inked from a staff's top line to its bottom line; staves of one extent, one under the other, are
    # one system where such columns also cross the gap between them; a system's bars run through all its staves (a lone
    # staff's must also stop at it: a stem runs on past one side)
    def dark(f, x, y0, y1):
        x = int(x)
        ys = np.arange(max(0, int(np.floor(y0))), min(H, int(np.ceil(y1))))
        return float((D[ys, x] >= 0.5 * f["lvl"]).mean()) if 0 <= x < W and len(ys) else 0.0

    def staff_y(f, x):
        return float(np.interp(x, f["xs"], f["tops"]))

    for f in found:
        f["barcols"] = [x for x in range(int(f["x0"]) - 2, int(f["x1"]) + 3) if dark(f, x, staff_y(f, x) - 0.5, staff_y(f, x) + 4 * f["s"] + 0.5) >= 0.9]

    def same(u, v):
        tol = max(4, 2 * u["s"])
        return abs(u["x0"] - v["x0"]) <= tol and abs(u["x1"] - v["x1"]) <= tol and abs(u["s"] - v["s"]) <= max(0.3, 0.1 * u["s"])

    systems, used = [], [False] * len(found)
    for k, f in enumerate(found):
        if used[k]:
            continue
        used[k] = True
        sysf = [f]
        while True:
            u = sysf[-1]
            # the nearest staff below in the same columns: it joins when it has the same extent and bars cross the gap
            below = [j for j in range(len(found)) if not used[j] and found[j]["top"] > u["top"] + 4 * u["s"]
                     and min(u["x1"], found[j]["x1"]) - max(u["x0"], found[j]["x0"]) > 0.5 * (u["x1"] - u["x0"])]
            if not below:
                break
            j = min(below, key=lambda j: found[j]["top"])
            v = found[j]
            if not same(u, v):
                break
            shared = [x for x in u["barcols"] if any(abs(x - z) <= 1 for z in v["barcols"])]
            if sum(1 for x in shared if dark(u, x, staff_y(u, x) + 4 * u["s"] + 0.5, staff_y(v, x) - 0.5) >= 0.8) < 2:
                break
            used[j] = True
            sysf.append(v)
        systems.append(sysf)
    out = []
    for sysf in systems:
        f0, fl, s = sysf[0], sysf[-1], float(np.median([f["s"] for f in sysf]))
        x0, x1 = float(np.median([f["x0"] for f in sysf])), float(np.median([f["x1"] for f in sysf]))
        bars, run = [], []

        def close(run):                                 # a bar's x: its columns weighted by their ink in a gap (only the bar inks there)
            if run:
                wts = np.array([max(float(D[min(H - 1, int(staff_y(f0, x) + 2.5 * s)), x]), 1e-6) for x in run])
                bars.append(float((np.array(run) + 0.5) @ wts / wts.sum()))

        for x in range(max(0, int(x0) - 2), min(W, int(x1) + 3)):
            top, bot = staff_y(f0, x) - 0.5, staff_y(fl, x) + 4 * s + 0.5
            ok = dark(f0, x, top, bot) >= 0.9
            if ok:                                          # a bar stops at its system (a ray runs on), a lone staff's on both sides (a stem runs on past one)
                above, below = dark(f0, x, top - 2 * s, top - 0.5 * s), dark(f0, x, bot + 0.5 * s, bot + 2 * s)
                ok = (max if len(sysf) == 1 else min)(above, below) < 0.5
            if ok:
                if run and x - run[-1] > 1:
                    close(run)
                    run = []
                run.append(x)
        close(run)
        tops = [f["top"] for f in sysf]
        n = len(sysf)
        pitch = (tops[-1] - tops[0]) / (n - 1) if n > 1 else 0.0
        out.append({"rect": [_r(x0, 2), _r(tops[0], 2), _r(x1 - x0, 2), _r(tops[-1] + 4 * s - tops[0], 2)], "staves": n, "lines": 5,
                    "spacing": _r(s, 2), "bars": [_r(v, 1) for v in bars], "tops": [_r(v, 2) for v in tops],
                    "pitch_err": _r(max(abs(t - (tops[0] + k * pitch)) for k, t in enumerate(tops)), 2),
                    "drift": _r(float(np.median([f["b"] for f in sysf])) * (x1 - x0), 2),
                    "ink": _r(float(np.median([f["lvl"] for f in sysf])), 3)})
    out.sort(key=lambda r: (r["rect"][1], r["rect"][0]))
    return {"count": int(sum(o["staves"] for o in out)), "spacing": _r(float(np.median([o["spacing"] for o in out])), 2),
            "drift": _r(float(np.median([o["drift"] for o in out])), 2), "systems": out}


# ---------------------------------------------------------------- all still-image measures

def measure(frames, centre=None, levels=None):
    """every still-image measure of one image or a pooled list of frames (levels: see strokes)"""
    fl = as_frames(frames)
    return {"edges": edges(fl), "orientation": orientation(fl, centre), "palette_stats": palette_stats(fl),
            "strokes": strokes(fl, levels=levels), "grain": grain(fl), "pixel_grid": pixel_grid(fl),
            "screen": screen(fl), "gradient_stops": gradient_stops(fl), "convergence": convergence(fl)}


def load_frames(path, max_frames=3):
    """up to `max_frames` frames spread over a file (float32 RGB 0..1)"""
    from PIL import Image
    im = Image.open(path)
    n = getattr(im, "n_frames", 1)
    idx = sorted({round(i * (n - 1) / max(max_frames - 1, 1)) for i in range(min(n, max_frames))})
    out = []
    for k in idx:
        im.seek(k)
        out.append(np.asarray(im.convert("RGB"), np.float32) / 255)
    return out


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    if len(sys.argv) < 2:
        sys.exit("usage: python tools/metrics.py <image or gif>")
    fr = load_frames(sys.argv[1])
    print(json.dumps({**measure(fr), "staves": staves(fr[:1])}, indent=1))
