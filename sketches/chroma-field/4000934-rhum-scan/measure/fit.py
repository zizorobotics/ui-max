"""Fit the blurred colour masses of arena-4000934 as feathered ellipses, the way the shape system draws them
(exact ellipse distance, a Gaussian edge of sigma = feather / 4, composited 'over' in linear light, in document
order over a flat ground), first to the gif's time-mean, then per frame (geometry only, colours held) so the
masses' drift becomes keys. Writes fit.json beside this file.
python sketches/chroma-field/4000934-rhum-scan/measure/fit.py
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageFilter
from scipy.optimize import least_squares
from scipy.special import erf

HERE = Path(__file__).resolve().parent
S = 4                                     # fit on a 4x cut-down (120 x 68)
W, H = 480, 270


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
    """Exact signed distance to an axis-aligned ellipse (Newton on the closest point's parameter)."""
    qx, qy = np.abs(px), np.abs(py)
    t = np.arctan2(a * qy, b * qx)
    for _ in range(8):
        c, s = np.cos(t), np.sin(t)
        f = (a * a - b * b) * c * s - qx * a * s + qy * b * c
        fp = (a * a - b * b) * (c * c - s * s) - qx * a * c - qy * b * s
        t = t - f / np.where(np.abs(fp) < 1e-9, 1e-9, fp)
        t = np.clip(t, 0, np.pi / 2)
    ex, ey = a * np.cos(t), b * np.sin(t)
    d = np.hypot(qx - ex, qy - ey)
    inside = (qx / a) ** 2 + (qy / b) ** 2 < 1
    return np.where(inside, -d, d)


NG = 8  # per layer: cx, cy, rx, ry, rot (deg, clockwise), feather; then colour r, g, b (linear)


def render(geo, cols, bg):
    out = np.broadcast_to(bg, X.shape + (3,)).copy()
    for g, col in zip(geo, cols):
        cx, cy, rx, ry, rot, fe = g
        th = np.radians(rot)
        dx, dy = X - cx, Y - cy
        lx = np.cos(th) * dx + np.sin(th) * dy
        ly = -np.sin(th) * dx + np.cos(th) * dy
        d = ellipse_dist(lx, ly, max(rx, 1), max(ry, 1))
        sig = np.sqrt((fe / 4) ** 2 + 1 / 12)
        cov = (0.5 - 0.5 * erf(d / (sig * np.sqrt(2))))[..., None]
        out = col * cov + out * (1 - cov)
    return out


# the first guess, read off the time-mean by eye (bottom layer first); the ground is the red
LAYERS = [
    ('pink band', [260, 165, 300, 45, -15, 160], '#e2687c'),
    ('violet', [70, 105, 170, 80, -10, 200], '#843283'),
    ('navy', [215, 5, 120, 55, 0, 160], '#0c2587'),
    ('blue-violet corner', [20, -5, 90, 45, 0, 160], '#452c91'),
    ('sage', [440, 45, 120, 95, 0, 160], '#5f8a66'),
    ('olive edge', [490, 145, 40, 50, 0, 120], '#5a6e48'),
    ('pink light', [275, 160, 90, 25, -15, 120], '#e8788a'),
]
BG = '#d93e3e'
names = [l[0] for l in LAYERS]
K = len(LAYERS)
lo_g = [-200, -200, 8, 8, -90, 8]
hi_g = [700, 500, 600, 400, 90, 600]


def pack(geo, cols, bg):
    return np.concatenate([np.ravel(geo), np.ravel(cols), bg])


def unpack(v):
    geo = v[:K * 6].reshape(K, 6)
    cols = v[K * 6:K * 9].reshape(K, 3)
    bg = v[K * 9:K * 9 + 3]
    return geo, cols, bg


mean_t = target_of(Image.open(HERE / 'mean.png').convert('RGB'))
geo0 = np.array([l[1] for l in LAYERS], dtype=np.float64)
cols0 = np.array([hex2lin(l[2]) for l in LAYERS])
bg0 = hex2lin(BG)


def resid_all(v):
    geo, cols, bg = unpack(v)
    return (lin_to_srgb(render(geo, cols, bg)) - mean_t).ravel()


lo = pack(np.tile(lo_g, (K, 1)), np.zeros((K, 3)), np.zeros(3))
hi = pack(np.tile(hi_g, (K, 1)), np.ones((K, 3)), np.ones(3))
v0 = np.clip(pack(geo0, cols0, bg0), lo + 1e-6, hi - 1e-6)
r0 = resid_all(v0)
sol = least_squares(resid_all, v0, bounds=(lo, hi), x_scale='jac', max_nfev=400)
geo, cols, bg = unpack(sol.x)
rms0 = np.sqrt(np.mean(r0 ** 2)) * 255
rms1 = np.sqrt(np.mean(sol.fun ** 2)) * 255
print('mean fit: rms %.2f -> %.2f (0-255), %d evaluations' % (rms0, rms1, sol.nfev))
print('ground', lin2hex(bg))
for n, g, c in zip(names, geo, cols):
    print('  %-20s at (%6.1f, %6.1f) r (%6.1f, %6.1f) rot %6.1f feather %6.1f  %s' % (n, *g, lin2hex(c)))
fitted = lin_to_srgb(render(geo, cols, bg))
Image.fromarray((np.clip(fitted, 0, 1) * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR).save(HERE / 'fit_mean.png')

# per frame: geometry only, colours and ground held, pulled lightly toward the mean fit
gdir = HERE / 'gif'
frames = sorted(gdir.glob('f_*.png'))
# free per frame: cx, cy, rx, ry and the feather (a frame's edges are sharper than the time-mean's, which the
# motion has softened); the tilt is held. A spring to the mean fit per px keeps the big ellipses from trading place
# for size (10 px of drift ~ 0.25/255 of rms at 0.08).
FREE = [0, 1, 2, 3, 5]
lam = np.array([0.08, 0.08, 0.06, 0.06, 0.03])
per = []
prev = geo[:, FREE].copy()
for fp in frames:
    tgt = target_of(Image.open(fp).convert('RGB'))

    def resid_f(v):
        g = geo.copy()
        g[:, FREE] = v.reshape(K, len(FREE))
        r = (lin_to_srgb(render(g, cols, bg)) - tgt).ravel()
        return np.concatenate([r, (lam * (g[:, FREE] - geo[:, FREE])).ravel()])

    held = np.sqrt(np.mean(resid_f(geo[:, FREE].ravel())[:tgt.size] ** 2)) * 255
    lo_f = np.tile(np.array(lo_g)[FREE], K)
    hi_f = np.tile(np.array(hi_g)[FREE], K)
    s = least_squares(resid_f, np.clip(prev.ravel(), lo_f + 1e-6, hi_f - 1e-6), bounds=(lo_f, hi_f), x_scale='jac', max_nfev=80)
    g = geo.copy()
    g[:, FREE] = s.x.reshape(K, len(FREE))
    per.append(g)
    prev = g[:, FREE]
    print('frame %s rms held %.2f fitted %.2f' % (fp.stem, held, np.sqrt(np.mean(s.fun[:tgt.size] ** 2)) * 255))
per = np.array(per)                       # T, K, 6
# smooth over time (a 1-2-1 filter twice): the per-frame fits carry the grain's noise
sm = per.copy()
for _ in range(2):
    pad = np.concatenate([sm[:1], sm, sm[-1:]])
    sm = 0.25 * pad[:-2] + 0.5 * pad[1:-1] + 0.25 * pad[2:]
for k, n in enumerate(names):
    rng = sm[:, k, :].max(0) - sm[:, k, :].min(0)
    print('  %-20s moves: x %.1f y %.1f rx %.1f ry %.1f rot %.1f feather %.1f' % (n, *rng))
out = {
    'ground': lin2hex(bg),
    'layers': [{'name': n, 'at': [round(g[0], 1), round(g[1], 1)], 'r': [round(g[2], 1), round(g[3], 1)], 'rotate': round(g[4], 2),
                'feather': round(g[5], 1), 'fill': lin2hex(c)} for n, g, c in zip(names, geo, cols)],
    'frames': [[{'at': [round(f[0], 1), round(f[1], 1)], 'r': [round(f[2], 1), round(f[3], 1)], 'rotate': round(f[4], 2), 'feather': round(f[5], 1)}
                for f in fr] for fr in sm],
    'rms_mean': round(rms1, 2),
}
json.dump(out, open(HERE / 'fit.json', 'w'), indent=1)
print('wrote fit.json, fit_mean.png')
