# Is the swirl a fixed hue field cycling in time? For each frame, the residual d = hue_f - hue_0 + f/N (turns, wrapped)
# over well-saturated pixels: its circular mean (a global phase lag) and its spread 1 - R (0 = one field, rigidly
# cycling). Also the best-fit rotation of the field about the centre (degrees) by trying turns of frame 0.
# usage: python stable.py <cx> <cy>
import sys
import numpy as np
from PIL import Image, ImageFilter

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
cx, cy = float(sys.argv[1]), float(sys.argv[2])
N = 39


def hsv(f):
    a = np.asarray(Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB').filter(ImageFilter.GaussianBlur(6))).astype(float) / 255.0
    mx, mn = a.max(axis=2), a.min(axis=2)
    d = np.maximum(mx - mn, 1e-6)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6.0
    return h, (mx - mn) / np.maximum(mx, 1e-6)


h0, s0 = hsv(0)
for f in range(0, N, 3):
    h, s = hsv(f)
    m = (s > 0.5) & (s0 > 0.5)
    d = 2 * np.pi * (h - h0 + f / N)
    c, sn = np.cos(d[m]).mean(), np.sin(d[m]).mean()
    R = np.hypot(c, sn)
    lag = np.arctan2(sn, c) / (2 * np.pi)
    # rotation test: turn frame 0's hue field by a degrees about the centre and compare circularly
    best = None
    for adeg in range(-60, 61, 10):
        im0 = Image.fromarray((np.stack([np.cos(2 * np.pi * h0), np.sin(2 * np.pi * h0)], -1) * 127 + 128).astype(np.uint8).repeat(1, -1)[..., [0, 1, 0]])
        rot = np.asarray(im0.rotate(adeg, center=(cx, cy), resample=Image.BILINEAR)).astype(float)
        hc, hs = (rot[..., 0] - 128) / 127, (rot[..., 1] - 128) / 127
        hr = np.arctan2(hs, hc) / (2 * np.pi)
        dd = 2 * np.pi * (h - hr + f / N)
        mm = m[...]
        RR = np.hypot(np.cos(dd[mm]).mean(), np.sin(dd[mm]).mean())
        if best is None or RR > best[0]:
            best = (RR, adeg)
    print(f'f{f:02d} lag {lag:+.2f} turns  spread {1 - R:.2f}  | best turn of frame 0: {best[1]:+d} deg (spread {1 - best[0]:.2f})')
