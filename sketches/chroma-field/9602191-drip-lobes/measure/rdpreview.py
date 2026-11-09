"""Preview the drip rule (Gray-Scott + a pull from the cell above) on the CPU with numpy, the same rule as sketch.js,
for a few (feed, rate, drip) sets: writes rd_<n>.png (B, upscaled 4x, through a blue-lilac-pink map) side by side
with the reference frame 0. python sketches/chroma-field/9602191-drip-lobes/measure/rdpreview.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
W = H = 180   # (a multiple of 3: the seed blocks)
SETS = [(0.035, 0.059, 0.07), (0.033, 0.058, 0.07), (0.037, 0.0585, 0.07)]
W = H = 120   # the piece's grid (a sixth of 720)


def lap(X):
    e = np.roll(X, 1, 0) + np.roll(X, -1, 0) + np.roll(X, 1, 1) + np.roll(X, -1, 1)
    c = np.roll(np.roll(X, 1, 0), 1, 1) + np.roll(np.roll(X, 1, 0), -1, 1) + np.roll(np.roll(X, -1, 0), 1, 1) + np.roll(np.roll(X, -1, 0), -1, 1)
    return 0.2 * e + 0.05 * c - X


def grow(f, k, drip, steps=2400, seed=1):
    rng = np.random.default_rng(seed)
    seedm = (rng.random((H // 3, W // 3)) < 0.08).repeat(3, 0).repeat(3, 1)
    A = np.where(seedm, 0.5, 1.0)
    B = np.where(seedm, 0.25, 0.0)
    for _ in range(steps):
        abb = A * B * B
        na = A + lap(A) - abb + f * (1 - A)
        nb = B + 0.5 * lap(B) + abb - (k + f) * B
        upA, upB = np.roll(A, 1, 0), np.roll(B, 1, 0)       # the cell above (y - 1)
        A = np.clip(na + (upA - na) * drip, 0, 1)
        B = np.clip(nb + (upB - nb) * drip, 0, 1)
    return A, B


ref = Image.open(HERE / 'gif' / 'f_000.png').convert('RGB').resize((360, 360))
for n, (f, k, d) in enumerate(SETS):
    A, B = grow(f, k, d)
    t = np.clip(B / max(B.max(), 1e-6), 0, 1)[..., None]
    lo, mid, hi = np.array([100, 108, 219]), np.array([156, 146, 219]), np.array([222, 150, 222])
    col = np.where(t < 0.5, lo + (mid - lo) * (t / 0.5), mid + (hi - mid) * ((t - 0.5) / 0.5))
    img = Image.fromarray(col.astype(np.uint8)).resize((360, 360), Image.BILINEAR)
    sheet = Image.new('RGB', (728, 360), (255, 255, 255))
    sheet.paste(ref, (0, 0)); sheet.paste(img, (368, 0))
    sheet.save(HERE / ('rd_%d.png' % n))
    print('set %d feed %.4f rate %.4f drip %.2f: B mean %.3f max %.3f, share above half max %.2f' % (n, f, k, d, B.mean(), B.max(), (B > 0.5 * B.max()).mean()))
