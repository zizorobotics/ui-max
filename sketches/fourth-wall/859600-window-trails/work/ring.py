# The ring's path: on frame 0 (luma), cast rays from a centre; along each ray the ring is where the screen is not the
# editor's white (luma < thr, after a 2 px blur); the window centre's path is the midpoint of the ring's inner and outer
# edges on that ray. Fits a Fourier series (n <= 3) to the path as a function of the polar angle about its mean and prints
# it, plus the background's levels. usage: python ring.py <cx> <cy> <thr>
import sys
import numpy as np
from PIL import Image, ImageFilter

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
cx, cy, thr = float(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3])
im = Image.open(f'{here}/../ref/f00.png').convert('L').filter(ImageFilter.GaussianBlur(2))
L = np.asarray(im).astype(float) / 255.0
H, W = L.shape
pts = []
for deg in range(0, 360, 5):
    th = np.radians(deg)
    inner = outer = None
    for r in np.arange(5, 160, 0.5):
        x, y = cx + r * np.cos(th), cy - r * np.sin(th)
        if not (0 <= x < W - 1 and 0 <= y < H - 1):
            break
        dark = L[int(y), int(x)] < thr
        if dark and inner is None:
            inner = r
        if dark:
            outer = r
    if inner is not None:
        mid = 0.5 * (inner + outer)
        pts.append((deg, inner, outer, cx + mid * np.cos(th), cy - mid * np.sin(th)))
for p in pts[::3]:
    print('deg %3d inner %5.1f outer %5.1f -> centre path (%.1f, %.1f)' % p)
P = np.array([(p[3], p[4]) for p in pts])
m = P.mean(axis=0)
ang = np.arctan2(-(P[:, 1] - m[1]), P[:, 0] - m[0])
cols = [np.ones_like(ang)]
for n in (1, 2, 3):
    cols += [np.cos(n * ang), np.sin(n * ang)]
A = np.stack(cols, 1)
cxs = np.linalg.lstsq(A, P[:, 0], rcond=None)[0]
cys = np.linalg.lstsq(A, P[:, 1], rcond=None)[0]
res = np.sqrt(((A @ cxs - P[:, 0]) ** 2 + (A @ cys - P[:, 1]) ** 2).mean())
print('mean', np.round(m, 1), 'fourier x', np.round(cxs, 2).tolist(), 'y', np.round(cys, 2).tolist(), 'rms %.2f px' % res)
print('levels: editor white (x 300-390, y 100-180) %.2f, editor left (x 5-110, y 100-190) %.2f, bottom band (y 210-224) %.2f, hole (cx, cy) %.2f' % (
    L[100:180, 300:390].mean(), L[100:190, 5:110].mean(), L[210:224, :].mean(), L[int(cy) - 5:int(cy) + 5, int(cx) - 5:int(cx) + 5].mean()))
