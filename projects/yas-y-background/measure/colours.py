"""Colour statistics of a frame: black level, background tint, violet hue, brightest lavender, white lines.

usage: python colours.py <image> [<image> ...]
Prints, per image: percentiles of luminance, the mean colour of the darkest 50 %, the corner and edge background
colours, the hue and saturation of the coloured pixels (by brightness band), and the brightest 0.1 %.
"""
import sys
import numpy as np
from PIL import Image


def srgb_to_lin(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hexs(rgb):
    return '#%02x%02x%02x' % tuple(int(round(v)) for v in rgb)


def hue_sat(rgb):
    r, g, b = [rgb[..., i] / 255.0 for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    d = mx - mn + 1e-9
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    s = np.where(mx > 0, (mx - mn) / (mx + 1e-9), 0)
    return h, s, mx


def report(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float64)
    H, W, _ = im.shape
    lin = srgb_to_lin(im)
    Y = 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]
    print(f'== {path}  {W}x{H}')
    ps = [1, 10, 25, 50, 75, 90, 95, 99, 99.9]
    print('  luminance (linear) percentiles: ' + ', '.join(f'p{p}={np.percentile(Y, p):.4f}' for p in ps))
    print(f'  mean linear luminance {Y.mean():.4f}')
    flat = im.reshape(-1, 3)
    order = np.argsort(Y.reshape(-1))
    dark = flat[order[: len(order) // 2]].mean(0)
    print(f'  mean of darkest 50 %: {hexs(dark)}')
    b = max(8, W // 40)
    regions = {
        'top-left': im[:b, :b], 'top-right': im[:b, -b:], 'bottom-left': im[-b:, :b], 'bottom-right': im[-b:, -b:],
        'left-mid': im[H // 2 - b: H // 2 + b, :b], 'right-mid': im[H // 2 - b: H // 2 + b, -b:],
    }
    print('  background samples: ' + ', '.join(f'{k} {hexs(np.median(v.reshape(-1, 3), 0))}' for k, v in regions.items()))
    h, s, v = hue_sat(im)
    for lo, hi in [(0.15, 0.35), (0.35, 0.6), (0.6, 0.85), (0.85, 1.01)]:
        m = (v >= lo) & (v < hi)
        if m.sum() < 50:
            continue
        hh = h[m]
        # circular mean of hue
        ang = np.deg2rad(hh)
        mh = (np.rad2deg(np.arctan2(np.sin(ang).mean(), np.cos(ang).mean())) + 360) % 360
        print(f'  value {lo:.2f}-{hi:.2f}: {m.mean() * 100:5.2f} % of pixels, hue {mh:5.1f}, sat {s[m].mean():.2f}, mean {hexs(im[m].mean(0))}')
    top = flat[order[-max(1, len(order) // 1000):]].mean(0)
    print(f'  brightest 0.1 %: {hexs(top)}')


for p in sys.argv[1:]:
    report(p)
