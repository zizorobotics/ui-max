"""Find every star of arena-11579709 (LEO GEMINI ARIES): correlate the picture's darkness with a star outline of the
measured size (the same concave four-point star as plugins/system/mark-grid draws: a square less a disc at each corner
through two tips), take the peaks, refine them sub-pixel; then read each word's lattice (a half pitch both ways).

    python sketches/type-ascii/11579709-star-specimen/measure/stars.py [--span 20.5] [--stroke 1.2] [--show]
Writes measure/stars.json: [[x, y, score], ...] in pixel-index coordinates.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.signal import fftconvolve

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/11579709-6b6426c7af846b1865d735ac23108eded5d65055/original.jpg"
argv = sys.argv[1:]
SPAN = float(argv[argv.index("--span") + 1]) if "--span" in argv else 20.5
STROKE = float(argv[argv.index("--stroke") + 1]) if "--stroke" in argv else 1.2

rgb = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float64) / 255.0
L = rgb @ np.array([0.2126, 0.7152, 0.0722])
paper = np.median(L)
D = np.clip(paper - L, 0, None)


WAIST = float(argv[argv.index("--waist") + 1]) if "--waist" in argv else 1 - 0.5 ** 0.5


def star_sdf(qx, qy, s):
    # the plugin's star: the corner circle through both tips and the waist (w, w), centred at (c, c)
    c = (1 - 2 * WAIST ** 2) / (2 * (1 - 2 * WAIST))
    r = 2 ** 0.5 * (c - WAIST)
    ax, ay = np.abs(qx) / s, np.abs(qy) / s
    sq = np.maximum(ax, ay) - 1.0
    cd = r - np.hypot(ax - c, ay - c)
    return np.maximum(sq, cd) * s


def template(span, stroke, ss=4):
    s = span / 2
    R = int(np.ceil(s + 3))
    n = 2 * R + 1
    # ss x ss samples inside each pixel (pixel centres at integer offsets -R..R)
    g = (np.repeat(np.arange(-R, R + 1), ss) + np.tile((np.arange(ss) + 0.5) / ss - 0.5, n)).astype(np.float64)
    qx, qy = np.meshgrid(g, g)
    d = np.abs(star_sdf(qx, qy, s)) - stroke / 2
    cov = (d < 0).astype(np.float64)
    return cov.reshape(n, ss, n, ss).mean(axis=(1, 3))


T = template(SPAN, STROKE)
Tz = T - T.mean()
C = fftconvolve(D, Tz[::-1, ::-1], mode="same")
C /= (Tz * Tz).sum() ** 0.5
# peaks: local maxima over a window of a third of the pitch, above a share of the best
mx = ndi.maximum_filter(C, size=int(SPAN * 0.35) | 1)
thr = 0.35 * C.max()
ys, xs = np.nonzero((C == mx) & (C > thr))
out = []
for y, x in zip(ys, xs):
    if 1 <= y < C.shape[0] - 1 and 1 <= x < C.shape[1] - 1:
        def para(m, c, p):
            den = m - 2 * c + p
            return 0.0 if den >= 0 else 0.5 * (m - p) / den
        dx = para(C[y, x - 1], C[y, x], C[y, x + 1])
        dy = para(C[y - 1, x], C[y, x], C[y + 1, x])
        out.append([round(float(x + dx), 2), round(float(y + dy), 2), round(float(C[y, x] / C.max()), 3)])
out.sort(key=lambda p: (p[1], p[0]))
print(f"paper {paper:.4f}; {len(out)} stars (threshold 0.35 of the best); waist {WAIST:.3f} span {SPAN} stroke {STROKE}: "
      f"mean peak {np.mean([C[int(round(p[1])), int(round(p[0]))] for p in out]):.4f}")
if "--nowrite" in argv:
    sys.exit(0)
sc = np.array([p[2] for p in out])
print("scores: min %.3f, p10 %.3f, median %.3f" % (sc.min(), np.percentile(sc, 10), np.median(sc)))
P = np.array([[p[0], p[1]] for p in out])
dd = np.sqrt(((P[:, None, :] - P[None, :, :]) ** 2).sum(-1))
np.fill_diagonal(dd, np.inf)
nn = dd.min(1)
print("nearest neighbour: median %.2f, p10 %.2f, p90 %.2f" % (np.median(nn), np.percentile(nn, 10), np.percentile(nn, 90)))
json.dump(out, open(HERE / "stars.json", "w"))
if "--show" in argv:
    # the stars as dots over a faint copy of the picture
    im = Image.fromarray((255 * (0.6 + 0.4 * L)).clip(0, 255).astype(np.uint8)).convert("RGB")
    px = im.load()
    for x, y, s in out:
        for ddx in (-1, 0, 1):
            for ddy in (-1, 0, 1):
                xi, yi = int(round(x)) + ddx, int(round(y)) + ddy
                if 0 <= xi < im.width and 0 <= yi < im.height:
                    px[xi, yi] = (255, 0, 0)
    im.save(HERE / "stars.png")
    print("wrote", HERE / "stars.png")
