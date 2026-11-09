"""Re-fit the template's rays to the photograph: angle, then end (paper-ink-2).

python refit.py <ref.jpg> <template.json> <out.json> [sheet.png]
Each ray of the fan's two `rays` items keeps its origin. Its angle is searched within +-SPAN degrees (STEP apart) for the
line whose excess darkness (on the line minus the darker of two side lines 3 px off) summed from R0 to the template's
length is largest: a long ray 0.2 degrees off is 1.4 px off at its end, enough to lose it. Along the fitted angle the end
is the last radius whose WINDOW px mean excess is over EXCESS (crossings with staves and notes darken the side lines too,
so they do not count as the ray). Writes [{set, angle, length, fit, end}] and a sheet (fitted rays red, template ends blue).
"""
import json
import sys
import numpy as np
from PIL import Image, ImageDraw

SPAN, STEP = 0.8, 0.02
R0 = 90.0
EXCESS = 22.0
WINDOW = 8.0
DR = 1.0


def sample(g, xs, ys):
    h, w = g.shape
    xs = np.clip(xs, 0, w - 1.001)
    ys = np.clip(ys, 0, h - 1.001)
    x0 = np.floor(xs).astype(int)
    y0 = np.floor(ys).astype(int)
    fx = xs - x0
    fy = ys - y0
    return (g[y0, x0] * (1 - fx) * (1 - fy) + g[y0, x0 + 1] * fx * (1 - fy) + g[y0 + 1, x0] * (1 - fx) * fy
            + g[y0 + 1, x0 + 1] * fx * fy)


def excess(d, ox, oy, ang, rs):
    """ang: (A,) degrees, rs: (R,) -> (A, R) excess darkness, and an in-image mask."""
    t = np.radians(ang)[:, None]
    ux, uy = np.cos(t), np.sin(t)
    nx, ny = -uy, ux
    xs, ys = ox + rs[None, :] * ux, oy + rs[None, :] * uy
    h, w = d.shape
    ok = (xs > 1) & (xs < w - 2) & (ys > 1) & (ys < h - 2)
    on = np.max([sample(d, xs + o * nx, ys + o * ny) for o in (-0.5, 0.0, 0.5)], axis=0)
    side = np.max([sample(d, xs + o * nx, ys + o * ny) for o in (-3.0, 3.0)], axis=0)
    return np.where(ok, on - side, 0.0), ok


UNIQUE = '--unique' in sys.argv     # each fitted angle used once per set: rays at least MINSEP apart
MINSEP = 0.08
if UNIQUE:
    sys.argv.remove('--unique')
    SPAN = 0.5
ref_path, tpl_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
g = np.asarray(Image.open(ref_path).convert('L')).astype(np.float64)
d = np.clip(np.percentile(g, 90) - g, 0, None)
tpl = json.load(open(tpl_path, encoding='utf-8'))
items = tpl['systems']['fan']['generate']
result = []
fits = {}
for k, it in enumerate(items):
    ox, oy = it['origin']
    scored = []
    for j, (a, length) in enumerate(it['angles']):
        cand = np.arange(a - SPAN, a + SPAN + 1e-9, STEP)
        e, ok = excess(d, ox, oy, cand, np.arange(R0, length, DR))
        scored.append((j, cand, np.clip(e, 0, 60).sum(axis=1)))
    taken = []
    for j, cand, score in sorted(scored, key=lambda s: -s[2].max()):
        order = np.argsort(-score)
        pick = order[0]
        if UNIQUE:
            for q in order:
                if all(abs(cand[q] - t) >= MINSEP for t in taken):
                    pick = q
                    break
        taken.append(float(cand[pick]))
        fits[(k, j)] = float(cand[pick])
for k, it in enumerate(items):
    ox, oy = it['origin']
    for j, (a, length) in enumerate(it['angles']):
        fit = fits[(k, j)]
        rs2 = np.arange(R0, length + 80.0, DR / 2)
        e2, ok2 = excess(d, ox, oy, np.array([fit]), rs2)
        e2 = e2[0]
        n = int(WINDOW / (DR / 2))
        m = np.convolve(e2, np.ones(n) / n, mode='same')
        alive = np.nonzero((m > EXCESS) & ok2[0])[0]
        end = float(rs2[alive[-1]]) if len(alive) else None
        result.append({'set': k, 'angle': a, 'length': length, 'fit': round(fit, 3), 'end': end})
json.dump(result, open(out_path, 'w'), indent=0)
da = np.array([r['fit'] - r['angle'] for r in result])
de = np.array([r['end'] - r['length'] for r in result if r['end'] is not None])
print(len(result), 'rays;', sum(r['end'] is None for r in result), 'with no end found')
print('angle change: |median| %.3f, p90 |%.3f|' % (np.median(np.abs(da)), np.percentile(np.abs(da), 90)))
print('end - template length: median %.1f, p10 %.1f, p90 %.1f' % (np.median(de), np.percentile(de, 10), np.percentile(de, 90)))
if len(sys.argv) > 4:
    h, w = g.shape
    im = Image.open(ref_path).convert('RGB').resize((w * 2, h * 2), Image.LANCZOS)
    dr = ImageDraw.Draw(im)
    for r in result:
        ox, oy = items[r['set']]['origin']
        t = np.radians(r['fit'])
        L = r['end'] or 0
        dr.line([(ox * 2, oy * 2), ((ox + L * np.cos(t)) * 2, (oy + L * np.sin(t)) * 2)], fill=(255, 0, 0), width=1)
        t0 = np.radians(r['angle'])
        x2, y2 = (ox + r['length'] * np.cos(t0)) * 2, (oy + r['length'] * np.sin(t0)) * 2
        dr.ellipse([x2 - 2, y2 - 2, x2 + 2, y2 + 2], outline=(0, 120, 255))
    im.save(sys.argv[4])
    print('wrote', sys.argv[4])
