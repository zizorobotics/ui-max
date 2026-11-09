"""Fit a blurred colour field as feathered ellipses and key their drift per frame (colour-bloom-1, from arena-4000934).

The model is the shape system's own drawing: an exact ellipse distance, a Gaussian edge of sigma = feather / 4,
layers composited 'over' in linear light in document order over a flat ground. First every layer (place, radii, tilt,
feather, colour) is fitted to the frames' time-mean; then, per frame, place, radii and feather are refitted (colours
and tilt held) with a spring to the mean fit, smoothed over time, and written as keys.

  python recipes/chroma-field/scan-clip/fit.py --frames <folder of the gif's frames as png> --layers <layers.json>
         [--out <folder>] [--write <piece.json> --system <shape system name>] [--scale 4] [--spring 0.08]

layers.json: {"ground": "#rrggbb", "size": [w, h], "layers": [[name, [cx, cy, rx, ry, rotate, feather], "#rrggbb"], ...]}
(a first guess read off the time-mean by eye, bottom layer first; rotate in degrees clockwise, as the shape system).
--write replaces the shapes of that system in the document with a ground box and the keyed ellipses, and sets loop to
the frame count. Extract the gif's frames first (PIL: seek each frame, convert('RGB'), save).
"""
from pathlib import Path
import argparse
import json
import numpy as np
from PIL import Image, ImageFilter
from scipy.optimize import least_squares
from scipy.special import erf

ap = argparse.ArgumentParser()
ap.add_argument('--frames', required=True)
ap.add_argument('--layers', required=True)
ap.add_argument('--out', default=None)
ap.add_argument('--write', default=None)
ap.add_argument('--system', default='field')
ap.add_argument('--scale', type=int, default=4)
ap.add_argument('--spring', type=float, default=0.08)
args = ap.parse_args()

spec = json.load(open(args.layers))
W, H = spec['size']
S = args.scale
OUT = Path(args.out) if args.out else Path(args.layers).resolve().parent
OUT.mkdir(parents=True, exist_ok=True)
files = sorted(Path(args.frames).glob('*.png'))
assert files, 'no png frames in ' + args.frames


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hex2lin(h):
    return srgb_to_lin(np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]))


def lin2hex(c):
    s = np.clip(np.round(lin_to_srgb(np.asarray(c)) * 255), 0, 255).astype(int)
    return '#%02x%02x%02x' % tuple(s)


def target_of(img):
    im = img.filter(ImageFilter.GaussianBlur(3)).resize((W // S, H // S), Image.BOX)
    return np.asarray(im).astype(np.float64) / 255.0


ys, xs = np.mgrid[0:H // S, 0:W // S]
X = xs * S + (S - 1) / 2 + 0.5
Y = ys * S + (S - 1) / 2 + 0.5


def ellipse_dist(px, py, a, b):
    qx, qy = np.abs(px), np.abs(py)
    t = np.arctan2(a * qy, b * qx)
    for _ in range(8):
        c, s = np.cos(t), np.sin(t)
        f = (a * a - b * b) * c * s - qx * a * s + qy * b * c
        fp = (a * a - b * b) * (c * c - s * s) - qx * a * c - qy * b * s
        t = np.clip(t - f / np.where(np.abs(fp) < 1e-9, 1e-9, fp), 0, np.pi / 2)
    d = np.hypot(qx - a * np.cos(t), qy - b * np.sin(t))
    return np.where((qx / a) ** 2 + (qy / b) ** 2 < 1, -d, d)


def render(geo, cols, bg):
    out = np.broadcast_to(bg, X.shape + (3,)).copy()
    for (cx, cy, rx, ry, rot, fe), col in zip(geo, cols):
        th = np.radians(rot)
        dx, dy = X - cx, Y - cy
        d = ellipse_dist(np.cos(th) * dx + np.sin(th) * dy, -np.sin(th) * dx + np.cos(th) * dy, max(rx, 1), max(ry, 1))
        sig = np.sqrt((fe / 4) ** 2 + 1 / 12)
        cov = (0.5 - 0.5 * erf(d / (sig * np.sqrt(2))))[..., None]
        out = col * cov + out * (1 - cov)
    return out


names = [l[0] for l in spec['layers']]
K = len(names)
lo_g, hi_g = [-W / 2, -H, 8, 8, -90, 8], [W * 1.5, H * 2, W * 1.3, H * 1.5, 90, max(W, H)]
frames = [Image.open(f).convert('RGB') for f in files]
mean_img = Image.fromarray(np.clip(np.mean([np.asarray(f, np.float64) for f in frames], 0), 0, 255).astype(np.uint8))
mean_t = target_of(mean_img)


def unpack(v):
    return v[:K * 6].reshape(K, 6), v[K * 6:K * 9].reshape(K, 3), v[K * 9:]


v0 = np.concatenate([np.ravel([l[1] for l in spec['layers']]), np.ravel([hex2lin(l[2]) for l in spec['layers']]), hex2lin(spec['ground'])])
lo = np.concatenate([np.tile(lo_g, K), np.zeros(K * 3 + 3)])
hi = np.concatenate([np.tile(hi_g, K), np.ones(K * 3 + 3)])
sol = least_squares(lambda v: (lin_to_srgb(render(*unpack(v))) - mean_t).ravel(), np.clip(v0, lo + 1e-6, hi - 1e-6),
                    bounds=(lo, hi), x_scale='jac', max_nfev=400)
geo, cols, bg = unpack(sol.x)
print('time-mean fit rms %.2f / 255' % (np.sqrt(np.mean(sol.fun ** 2)) * 255))
for n, g, c in zip(names, geo, cols):
    print('  %-16s at (%6.1f, %6.1f) r (%6.1f, %6.1f) rotate %6.1f feather %6.1f  %s' % (n, *g, lin2hex(c)))
Image.fromarray((lin_to_srgb(render(geo, cols, bg)) * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR).save(OUT / 'fit_mean.png')

FREE = [0, 1, 2, 3, 5]
lam = args.spring * np.array([1, 1, 0.75, 0.75, 0.4])
per, prev = [], geo[:, FREE].copy()
for f in frames:
    tgt = target_of(f)

    def resid(v):
        g = geo.copy()
        g[:, FREE] = v.reshape(K, len(FREE))
        return np.concatenate([(lin_to_srgb(render(g, cols, bg)) - tgt).ravel(), (lam * (g[:, FREE] - geo[:, FREE])).ravel()])

    lo_f, hi_f = np.tile(np.array(lo_g)[FREE], K), np.tile(np.array(hi_g)[FREE], K)
    s = least_squares(resid, np.clip(prev.ravel(), lo_f + 1e-6, hi_f - 1e-6), bounds=(lo_f, hi_f), x_scale='jac', max_nfev=80)
    g = geo.copy()
    g[:, FREE] = s.x.reshape(K, len(FREE))
    per.append(g)
    prev = g[:, FREE]
sm = np.array(per)
for _ in range(2):                                   # a 1-2-1 filter twice: the per-frame fits carry the grain's noise
    pad = np.concatenate([sm[:1], sm, sm[-1:]])
    sm = 0.25 * pad[:-2] + 0.5 * pad[1:-1] + 0.25 * pad[2:]
T = len(frames)
fit = {'ground': lin2hex(bg), 'size': [W, H], 'frames': T,
       'layers': [{'name': n, 'rotate': round(float(g[4]), 2), 'fill': lin2hex(c)} for n, g, c in zip(names, geo, cols)],
       'keys': [[{'at': [round(float(fr[k][0]), 1), round(float(fr[k][1]), 1)], 'r': [round(float(fr[k][2]), 1), round(float(fr[k][3]), 1)],
                  'feather': round(float(fr[k][5]), 1)} for fr in sm] for k in range(K)]}
json.dump(fit, open(OUT / 'fit.json', 'w'), indent=1)
print('wrote', OUT / 'fit.json', 'and fit_mean.png;', T, 'frames')

if args.write:
    doc = json.load(open(args.write))
    shapes = [{'shape': 'box', 'rect': [-20, -20, W + 40, H + 40], 'fill': fit['ground']}]
    for k, L in enumerate(fit['layers']):
        keys = fit['keys'][k]
        shapes.append({'shape': 'ellipse',
                       'at': {'driver': 'keys', 'keys': [[round(t / T, 5), q['at']] for t, q in enumerate(keys)]},
                       'r': {'driver': 'keys', 'keys': [[round(t / T, 5), q['r']] for t, q in enumerate(keys)]},
                       'rotate': L['rotate'],
                       'feather': {'driver': 'keys', 'keys': [[round(t / T, 5), q['feather']] for t, q in enumerate(keys)]},
                       'fill': L['fill']})
    doc.setdefault('systems', {}).setdefault(args.system, {'type': 'shape'})['shapes'] = shapes
    doc['loop'] = T
    json.dump(doc, open(args.write, 'w'), indent=1)
    print('wrote the keyed ellipses into', args.write, 'systems.' + args.system)
