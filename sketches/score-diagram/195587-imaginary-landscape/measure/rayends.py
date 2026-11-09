"""Where does each of the template's rays end on the photograph? (paper-ink-2)

python rayends.py <ref.jpg> <template.json> <out.json> [sheet.png]
For every ray (origin, angle, length) in the fan's two `rays` items, the reference is sampled along the ray (bilinear, the
darkest of three samples across it, 0.6 px apart) and against two side lines 3 px off it. The ray's excess darkness
e(r) = on-ray - max(side lines) is high where the ray runs, whatever staff or note it crosses (those darken the side lines
too). The ray's end is the last radius whose 8 px window still averages an excess over EXCESS. Writes the measured lengths
next to the template's, and a sheet with the measured rays drawn red over the photograph.
"""
import json
import sys
import numpy as np
from PIL import Image, ImageDraw

EXCESS = 22.0      # grey levels over the side lines: a lone ray in the print is 60-110
WINDOW = 8.0       # px
R0 = 60.0          # start measuring here (the core is solid)
STEP = 0.5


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


ref_path, tpl_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
g = np.asarray(Image.open(ref_path).convert('L')).astype(np.float64)
paper = np.percentile(g, 90)
d = np.clip(paper - g, 0, None)
tpl = json.load(open(tpl_path, encoding='utf-8'))
items = tpl['systems']['fan']['generate']
h, w = g.shape
result = []
for k, it in enumerate(items):
    ox, oy = it['origin']
    for a, length in it['angles']:
        t = np.radians(a)
        ux, uy = np.cos(t), np.sin(t)
        nx, ny = -uy, ux
        rmax = length + 60.0
        rs = np.arange(R0, rmax, STEP)
        xs, ys = ox + rs * ux, oy + rs * uy
        ok = (xs > 1) & (xs < w - 2) & (ys > 1) & (ys < h - 2)
        rs, xs, ys = rs[ok], xs[ok], ys[ok]
        on = np.max([sample(d, xs + o * nx, ys + o * ny) for o in (-0.6, 0.0, 0.6)], axis=0)
        side = np.max([sample(d, xs + o * nx, ys + o * ny) for o in (-3.0, 3.0)], axis=0)
        e = on - side
        n = int(WINDOW / STEP)
        m = np.convolve(e, np.ones(n) / n, mode='same')
        alive = np.nonzero(m > EXCESS)[0]
        end = float(rs[alive[-1]]) if len(alive) else None
        result.append({'set': k, 'angle': a, 'length': length, 'measured': end})
json.dump(result, open(out_path, 'w'), indent=0)
diffs = [r['measured'] - r['length'] for r in result if r['measured'] is not None]
print(len(result), 'rays;', sum(r['measured'] is None for r in result), 'not found')
print('measured - template: median %.1f, p10 %.1f, p90 %.1f' % (np.median(diffs), np.percentile(diffs, 10), np.percentile(diffs, 90)))
short = [r for r in result if r['measured'] is not None and r['measured'] < r['length'] - 15]
long = [r for r in result if r['measured'] is not None and r['measured'] > r['length'] + 15]
print('ends >15 px before the template:', len(short), ' after:', len(long))
for r in sorted(short, key=lambda r: r['measured'] - r['length'])[:25]:
    print('  set %d angle %7.2f template %6.1f measured %6.1f' % (r['set'], r['angle'], r['length'], r['measured']))
if len(sys.argv) > 4:
    im = Image.open(ref_path).convert('RGB').resize((w * 2, h * 2), Image.LANCZOS)
    dr = ImageDraw.Draw(im)
    for r in result:
        it = items[r['set']]
        ox, oy = it['origin']
        t = np.radians(r['angle'])
        L = r['measured'] or 0
        dr.line([(ox * 2, oy * 2), ((ox + L * np.cos(t)) * 2, (oy + L * np.sin(t)) * 2)], fill=(255, 0, 0), width=1)
        L2 = r['length']
        x2, y2 = (ox + L2 * np.cos(t)) * 2, (oy + L2 * np.sin(t)) * 2
        dr.ellipse([x2 - 2, y2 - 2, x2 + 2, y2 + 2], outline=(0, 120, 255))
    im.save(sys.argv[4])
    print('wrote', sys.argv[4])
