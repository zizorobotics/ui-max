"""Read the strand ring of arena-14255254 by angle: where the strands are (mean radius, spread), how bright, what hue.
noir-line-1, CPU only.  python sketches/particle-matter/14255254-strand-ring/ring_profile.py [render]
Angles are screen degrees from the centre, 0 = right, counter-clockwise (y up), in 15 degree sectors.
"""
import math
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'particles-iqyk9i8fgfe', '14255254-pflow-coloring-f158-770x433-jpg', 'original.jpg')
src = os.path.join(HERE, 'renders', 'frame_000.png') if len(sys.argv) > 1 and sys.argv[1] == 'render' else REF
im = np.asarray(Image.open(src).convert('RGB'), dtype=np.float64) / 255.0
lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)
H, W, _ = im.shape
luma = 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]

# the ring's centre: the centre of the bright pixels' bounding ellipse (bright = top 3 %)
thr = np.percentile(luma, 97)
ys, xs = np.nonzero(luma > thr)
cx, cy = (xs.min() + xs.max()) / 2 + 0.5, (ys.min() + ys.max()) / 2 + 0.5
rx, ry = (xs.max() - xs.min()) / 2, (ys.max() - ys.min()) / 2
if src != REF:   # a render is read about the reference's own centre and sizes, so the sectors compare
    cx, cy, rx, ry = 395.0, 209.5, 178.5, 184.0
print(f'{os.path.basename(src)}: bright (> p97 {thr:.4f}) box x {xs.min()}..{xs.max()} y {ys.min()}..{ys.max()}; centre ({cx:.1f}, {cy:.1f}); half sizes {rx:.1f} x {ry:.1f}')
print(f'background: p10 luma {np.percentile(luma, 10):.5f}, median {np.median(luma):.5f}; corner mean sRGB {im[:40, :40].reshape(-1, 3).mean(0).round(3)}')

yy, xx = np.mgrid[0:H, 0:W]
dx, dy = xx + 0.5 - cx, -(yy + 0.5 - cy)
ang = (np.degrees(np.arctan2(dy, dx)) + 360) % 360
# normalised radius (1 on the bright box's ellipse)
rn = np.hypot(dx / rx, dy / ry)
lit = luma > np.percentile(luma, 94)
print('sector  n_lit  r_mean  r_p10  r_p90  luma_p90  hue (sRGB of the lit pixels, max channel 1)')
for a0 in range(0, 360, 15):
    m = lit & (ang >= a0) & (ang < a0 + 15) & (rn > 0.6) & (rn < 1.3)
    n = int(m.sum())
    if n < 5:
        print(f'{a0:4d}   {n:5d}')
        continue
    r = rn[m]
    w = luma[m]
    c = lin[m].mean(0)
    c = c / c.max()
    s = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
    hexc = '#' + ''.join(f'{int(round(v * 255)):02x}' for v in s)
    print(f'{a0:4d}   {n:5d}   {r.mean():5.3f}  {np.percentile(r, 10):5.3f}  {np.percentile(r, 90):5.3f}  {np.percentile(w, 90):7.4f}  {hexc}')
