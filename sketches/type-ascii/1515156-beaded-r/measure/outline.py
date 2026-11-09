"""The R's true outline and its drift, from arena-1515156's own frames.

A fused dot sits at a different place on the letter in frames whose grid phase differs (the R drifts over a fixed
grid). The start and end of the drift share nearly one phase (221.5 = 7 x 32 - 2.5, 129.4 = 4 x 32 + 1.4) and the R
rests there for half the loop, so a median keeps their beads: a LOW PERCENTILE (q) of the R blob's ink over all 120
frames moved back onto frame 0 keeps only what is black in nearly every frame: the letter. Each frame's offset is
refined by cross-correlation against that template (sub-pixel by a parabola through the peak).

Writes measure/r-template.png, measure/offsets.json (per frame dx, dy from frame 0) and measure/outline.json
(the 0.5 contours by marching squares, simplified, frame 0's place).

    python sketches/type-ascii/1515156-beaded-r/measure/outline.py [--q 10] [--tol 0.2]
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
GIF = HERE.parent / "gif"
N = 120


def load(i):
    a = np.asarray(Image.open(GIF / f"{i:03d}.png").convert("RGB"), dtype=np.float64) / 255.0
    return a @ np.array([0.2126, 0.7152, 0.0722])


def blob_ink(luma):
    """The R blob's ink (grey, anti-aliased edge kept): the biggest dark component, dilated 2 px for its edge."""
    ink = luma < 0.5
    lab, n = ndi.label(ink)
    sizes = ndi.sum(ink, lab, index=np.arange(1, n + 1))
    b = lab == (int(np.argmax(sizes)) + 1)
    b = ndi.binary_dilation(b, iterations=2)
    return np.clip(1.0 - luma, 0, 1) * b


def xcorr_peak(T, B, guess, R=5):
    """Offset p (dx, dy) maximising sum T(x - p) B(x) near guess; integer search then a parabola per axis."""
    gx, gy = int(round(guess[0])), int(round(guess[1]))
    scores = {}
    Tz = T - T.mean()
    for dy in range(gy - R, gy + R + 1):
        for dx in range(gx - R, gx + R + 1):
            scores[(dx, dy)] = float((np.roll(np.roll(Tz, dy, axis=0), dx, axis=1) * B).sum())
    (bx, by), s0 = max(scores.items(), key=lambda kv: kv[1])

    def para(m, c, p):
        den = m - 2 * c + p
        return 0.0 if den >= 0 else 0.5 * (m - p) / den

    sx = para(scores.get((bx - 1, by), s0), s0, scores.get((bx + 1, by), s0))
    sy = para(scores.get((bx, by - 1), s0), s0, scores.get((bx, by + 1), s0))
    return bx + sx, by + sy


def shift(a, dx, dy):
    return ndi.shift(a, (dy, dx), order=1, mode="constant", cval=0.0)


def march(T, level=0.5):
    """Closed iso-contours of T at level (marching squares), as lists of (x, y) in pixel-centre coordinates."""
    P = np.pad(T, 1)
    H, W = P.shape
    inside = P >= level

    def cross(e):
        kind, x, y = e
        if kind == "h":
            a, b = P[y, x], P[y, x + 1]
            t = (level - a) / (b - a)
            return (x + t - 1, y - 1)
        a, b = P[y, x], P[y + 1, x]
        t = (level - a) / (b - a)
        return (x - 1, y + t - 1)

    nbr = {}

    def link(e1, e2):
        nbr.setdefault(e1, []).append(e2)
        nbr.setdefault(e2, []).append(e1)

    for y in range(H - 1):
        for x in range(W - 1):
            a, b, c, d = inside[y, x], inside[y, x + 1], inside[y + 1, x + 1], inside[y + 1, x]
            if a == b == c == d:
                continue
            top, right, bottom, left = ("h", x, y), ("v", x + 1, y), ("h", x, y + 1), ("v", x, y)
            es = [e for e, on in ((top, a != b), (right, b != c), (bottom, c != d), (left, d != a)) if on]
            if len(es) == 2:
                link(es[0], es[1])
            else:
                centre = (P[y, x] + P[y, x + 1] + P[y + 1, x + 1] + P[y + 1, x]) / 4 >= level
                if a == centre:   # a's diagonal joined through the centre: cut off b and d
                    link(top, right)
                    link(left, bottom)
                else:
                    link(top, left)
                    link(right, bottom)
    loops = []
    seen = set()
    for start in nbr:
        if start in seen:
            continue
        loop = [start]
        seen.add(start)
        prev, cur = None, start
        while True:
            nxt = [e for e in nbr[cur] if e != prev and e not in seen]
            if not nxt:
                break
            prev, cur = cur, nxt[0]
            seen.add(cur)
            loop.append(cur)
        loops.append([cross(e) for e in loop])
    return loops


def simplify(pts, tol):
    """Douglas-Peucker on a closed loop (split at the two farthest points)."""
    P = np.array(pts)
    i0 = 0
    i1 = int(np.argmax(((P - P[0]) ** 2).sum(1)))

    def dp(Q):
        if len(Q) < 3:
            return list(range(len(Q)))
        a, b = Q[0], Q[-1]
        ab = b - a
        L = np.hypot(*ab)
        if L < 1e-9:
            d = np.hypot(*(Q - a).T)
        else:
            d = np.abs(ab[0] * (Q[:, 1] - a[1]) - ab[1] * (Q[:, 0] - a[0])) / L
        k = int(np.argmax(d))
        if d[k] <= tol:
            return [0, len(Q) - 1]
        left = dp(Q[: k + 1])
        right = dp(Q[k:])
        return left[:-1] + [j + k for j in right]

    A = np.vstack([P[i0:i1 + 1]])
    B = np.vstack([P[i1:], P[:1]])
    ka = dp(A)
    kb = dp(B)
    out = [A[j] for j in ka[:-1]] + [B[j] for j in kb[:-1]]
    return [[round(float(p[0]), 2), round(float(p[1]), 2)] for p in out]


def main():
    argv = sys.argv[1:]
    q = float(argv[argv.index("--q") + 1]) if "--q" in argv else 10.0
    tol = float(argv[argv.index("--tol") + 1]) if "--tol" in argv else 0.2
    track = json.load(open(HERE / "track.json"))
    inks = [blob_ink(load(i)) for i in range(N)]
    off = [(r["cx"] - track[0]["cx"], r["cy"] - track[0]["cy"]) for r in track]
    prev = HERE / "offsets.json"
    if prev.exists():
        off = [(o["dx"], o["dy"]) for o in json.load(open(prev))]
    for it in range(3):
        stack = np.stack([shift(inks[i], -off[i][0], -off[i][1]) for i in range(N)])
        T = np.percentile(stack, q, axis=0)
        new = [xcorr_peak(T, inks[i], off[i], R=3) for i in range(N)]
        o0 = new[0]
        new = [(p[0] - o0[0], p[1] - o0[1]) for p in new]
        moved = max(abs(a[0] - b[0]) + abs(a[1] - b[1]) for a, b in zip(off, new))
        off = new
        print(f"pass {it}: largest move {moved:.2f} px")
    stack = np.stack([shift(inks[i], -off[i][0], -off[i][1]) for i in range(N)])
    T = np.percentile(stack, q, axis=0)
    Image.fromarray((255 * (1 - T)).clip(0, 255).astype(np.uint8)).save(HERE / "r-template.png")
    json.dump([{"i": i, "dx": round(o[0], 3), "dy": round(o[1], 3)} for i, o in enumerate(off)], open(HERE / "offsets.json", "w"), indent=0)
    ph = np.array([[o[0] % 32, o[1] % 32] for o in off])
    print("phases: x spread %.1f, y spread %.1f (std)" % (ph[:, 0].std(), ph[:, 1].std()))
    loops = [l for l in march(T) if len(l) > 40]
    out = []
    for l in loops:
        s = simplify(l, tol)
        xs = [p[0] for p in s]
        ys = [p[1] for p in s]
        print(f"contour {len(l)} -> {len(s)} pts, box x {min(xs):.1f}-{max(xs):.1f} y {min(ys):.1f}-{max(ys):.1f}")
        out.append(s)
    json.dump(out, open(HERE / "outline.json", "w"))
    print("offset range dx %.2f..%.2f dy %.2f..%.2f" % (min(o[0] for o in off), max(o[0] for o in off), min(o[1] for o in off), max(o[1] for o in off)))


if __name__ == "__main__":
    main()
