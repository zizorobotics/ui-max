"""Where arena-1965622's mounds stand, as a screen-space mask (0 flat .. 1 tall): the reference's coarse texture energy
(the local spread of the picture once its fine lattice is blurred away) with its local darkness (tall tubes shade
themselves and the ground behind them), normalised and smoothed. Writes ../mounds.png (grey, the reference's size).
Run: python sketches/particle-matter/1965622-folded-walls/measure/mounds.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'procedural-aesthetics', '1965622-untitled',
                   'original.jpg')
g = np.asarray(Image.open(REF).convert('L')).astype(np.float64) / 255


def gauss(a, s):
    r = int(3 * s + 1)
    x = np.arange(-r, r + 1)
    k = np.exp(-0.5 * (x / s) ** 2)
    k /= k.sum()
    p = np.pad(a, r, mode='edge')
    p = np.apply_along_axis(lambda v: np.convolve(v, k, mode='valid'), 0, p)
    p = np.apply_along_axis(lambda v: np.convolve(v, k, mode='valid'), 1, p)
    return p


base = gauss(g, 2.0)
mean = gauss(base, 10.0)
var = gauss((base - mean) ** 2, 10.0)
spread = np.sqrt(np.maximum(var, 0))


def norm(a):
    lo, hi = np.percentile(a, 5), np.percentile(a, 95)
    return np.clip((a - lo) / max(hi - lo, 1e-6), 0, 1)


m = 0.65 * norm(spread) + 0.35 * norm(1 - mean)
m = gauss(m, 6.0)
m = norm(m)
print('mask mean', round(float(m.mean()), 3), 'share over 0.5', round(float((m > 0.5).mean()), 3))
Image.fromarray((m * 255).astype(np.uint8)).save(os.path.join(HERE, '..', 'mounds.png'))
Image.fromarray((m * 255).astype(np.uint8)).resize((250, 320)).save(os.path.join(HERE, 'mounds_small.png'))
