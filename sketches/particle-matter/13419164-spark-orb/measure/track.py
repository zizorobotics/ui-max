"""Per-frame centroid and extent of the lit pixels of a gif or a renders folder:
python track.py <gif-or-dir> <step> [thr]
x5..x95 and y5..y95 are the 5th and 95th percentiles of lit pixel positions; w is luma-weighted."""
import sys, glob, os
import numpy as np
from PIL import Image

src, step = sys.argv[1], int(sys.argv[2])
thr = float(sys.argv[3]) if len(sys.argv) > 3 else 0.25
frames = []
if os.path.isdir(src):
    for p in sorted(glob.glob(os.path.join(src, 'frame_*.png'))):
        frames.append(np.asarray(Image.open(p).convert('L'), np.float32) / 255)
else:
    im = Image.open(src)
    for k in range(getattr(im, 'n_frames', 1)):
        im.seek(k)
        frames.append(np.asarray(im.convert('L'), np.float32) / 255)
print('frame    cx    cy   x5  x95   y5  y95  lit')
for f in range(0, len(frames), step):
    a = frames[f]
    ys, xs = np.nonzero(a > thr)
    if len(xs) == 0:
        print(f'{f:4d}  none')
        continue
    w = a[ys, xs]
    cx, cy = float((xs * w).sum() / w.sum()), float((ys * w).sum() / w.sum())
    print(f'{f:4d}  {cx:5.0f} {cy:5.0f} {np.percentile(xs, 5):4.0f} {np.percentile(xs, 95):4.0f} {np.percentile(ys, 5):4.0f} {np.percentile(ys, 95):4.0f} {len(xs) / a.size:.3f}')
