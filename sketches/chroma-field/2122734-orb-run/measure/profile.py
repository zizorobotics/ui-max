"""Column and row profiles of the reference against our render (sRGB 0-255).

python sketches/chroma-field/2122734-orb-run/measure/profile.py [render.png]
"""
import sys
import numpy as np
from PIL import Image

ROOT = 'C:/Users/ASUS/Documents/Claude/UI-Design/'
REF = ROOT + 'collection/arena/procedural-aesthetics/2122734-photographic-paintings/original.jpg'
OURS = sys.argv[1] if len(sys.argv) > 1 else ROOT + 'sketches/chroma-field/2122734-orb-run/renders/frame_000.png'

ref = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
our = np.asarray(Image.open(OURS).convert('RGB')).astype(np.float64)
print('ref', ref.shape, 'ours', our.shape)


def lum(a):
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def box(a, y, x, r=2):
    return a[max(y - r, 0):y + r + 1, max(x - r, 0):x + r + 1].reshape(-1, 3).mean(0)


def fmt(c):
    return '%3d %3d %3d' % tuple(np.round(c))


print('\n== centre column x 186 (5x5 box), ref | ours')
for y in range(40, 470, 10):
    print('y %3d  ref %s   ours %s' % (y, fmt(box(ref, y, 186)), fmt(box(our, y, 186))))

print('\n== row widths: dark (luma < 60), blue (b - r > 40), any ink (luma < 200)')
for y in range(150, 440, 10):
    out = []
    for a in (ref, our):
        row = a[y - 1:y + 2].mean(0)
        L = lum(row)
        dk = np.where(L < 60)[0]
        bl = np.where(row[:, 2] - row[:, 0] > 40)[0]
        ink = np.where(L < 200)[0]
        s = lambda w: '%3d-%3d' % (w[0], w[-1]) if len(w) else '   -   '
        out.append('dark %s blue %s ink %s' % (s(dk), s(bl), s(ink)))
    print('y %3d  ref: %s  |  ours: %s' % (y, out[0], out[1]))

print('\n== rows across x (every 12 px), ref / ours')
for y in (215, 250, 290, 320, 345, 370, 395):
    print('-- y %d' % y)
    for x in range(60, 320, 12):
        print('   x %3d  ref %s   ours %s' % (x, fmt(box(ref, y, x, 1)), fmt(box(our, y, x, 1))))
