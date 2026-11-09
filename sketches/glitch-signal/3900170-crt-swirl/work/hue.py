# The swirl's hue field: blur away the ridges, take the HSV hue in turns, then (1) hue against angle on rings round the
# centre for one frame, (2) hue against radius on a few rays, (3) the hue at fixed points over the loop (the cycle speed),
# with circular unwrapping. usage: python hue.py <cx> <cy> <frame>
import sys
import colorsys
import numpy as np
from PIL import Image, ImageFilter

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
cx, cy, f0 = float(sys.argv[1]), float(sys.argv[2]), int(sys.argv[3])
N = 39


def hues(f, r=5):
    im = Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB').filter(ImageFilter.GaussianBlur(r))
    a = np.asarray(im).astype(float) / 255.0
    return a


def hue_at(a, x, y):
    r, g, b = a[int(round(y)), int(round(x))]
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    return h, s, v


a = hues(f0)
print('frame', f0, 'hue (turns) / sat on rings, angle 0 = +x, counter-clockwise on screen (y up)')
for R in (40, 80, 120, 160):
    row = []
    for k in range(16):
        th = 2 * np.pi * k / 16
        x, y = cx + R * np.cos(th), cy - R * np.sin(th)
        if 4 <= x < 496 and 4 <= y < 365:
            h, s, v = hue_at(a, x, y)
            row.append(f'{h:.2f}/{s:.1f}')
        else:
            row.append('  --  ')
    print(f'r{R:3d}', ' '.join(row))
print('hue along rays (r = 10..200 step 20)')
for deg in (0, 90, 180, 270):
    th = np.radians(deg)
    row = []
    for R in range(10, 210, 20):
        x, y = cx + R * np.cos(th), cy - R * np.sin(th)
        if 4 <= x < 496 and 4 <= y < 365:
            row.append(f'{hue_at(a, x, y)[0]:.2f}')
    print(f'{deg:3d}deg', ' '.join(row))
print('hue over the loop at points (unwrapped turns)')
pts = [(cx + 100, cy), (cx - 100, cy), (cx, cy - 90), (cx, cy + 90), (cx + 180, cy - 120)]
series = {p: [] for p in pts}
for f in range(N):
    af = hues(f)
    for p in pts:
        series[p].append(hue_at(af, *p)[0])
for p, s in series.items():
    u = np.unwrap(np.array(s) * 2 * np.pi) / (2 * np.pi)
    print(f'({p[0]:.0f},{p[1]:.0f})', 'total %+.2f turns over the loop;' % (u[-1] - u[0]), ' '.join(f'{v:+.2f}' for v in (u - u[0])[::3]))
