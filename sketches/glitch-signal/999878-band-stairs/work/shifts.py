# Per column band, the vertical shift that best maps frame f to frame f+1 (luma), and the residual: the clip's speed
# inside each strip and where it cuts. usage: python shifts.py <x0> <x1> <xstep> <band>
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
x0, x1, xs, band = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
L = [np.asarray(Image.open(f'{here}/../ref/f{f:02d}.png').convert('L'), dtype=np.float32) / 255 for f in range(60)]
cols = list(range(x0, x1, xs))
print('f   ' + ' '.join(f'{c:>7d}' for c in cols))
for f in range(60):
    a, b = L[f], L[(f + 1) % 60]
    row = []
    for c in cols:
        A = a[:, c:c + band].mean(axis=1)
        B = b[:, c:c + band].mean(axis=1)
        best, bs = 1e9, 0
        for s in range(-12, 13):
            # B(y) = A(y - s): content moved by s (positive = down)
            if s >= 0:
                e = np.abs(B[40 + s:460] - A[40:460 - s]).mean()
            else:
                e = np.abs(B[40:460 + s] - A[40 - s:460]).mean()
            if e < best:
                best, bs = e, s
        row.append(f'{bs:+3d}/{best * 100:3.0f}')
    print(f'{f:02d}  ' + ' '.join(row))
