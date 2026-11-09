# The newest window per frame: where the frame changed most from the one before (|f - f_prev| luma > thr, the largest
# blob's bounding box and centroid), plus the darkest fully black square of pane size near it. usage: python track.py <thr>
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
thr = float(sys.argv[1])
N = 68
W = np.array([0.2126, 0.7152, 0.0722])
L = [np.asarray(Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB')).astype(float) / 255.0 @ W for f in range(N)]
for f in range(N):
    d = np.abs(L[f] - L[f - 1])
    m = d > thr
    ys, xs = np.nonzero(m)
    if len(xs) < 20:
        print(f'f{f:02d} few changes ({len(xs)})')
        continue
    # robust box: the 5th-95th percentile of the changed pixels
    x0, x1 = np.percentile(xs, [5, 95])
    y0, y1 = np.percentile(ys, [5, 95])
    print(f'f{f:02d} n {len(xs):5d} box x {x0:5.1f}-{x1:5.1f} y {y0:5.1f}-{y1:5.1f} centre ({xs.mean():5.1f},{ys.mean():5.1f})')
