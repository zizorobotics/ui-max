"""Centre line and extent of the bright band of a still: columns for the left part, rows for the hook.
python band.py <img> <thr>"""
import sys
import numpy as np
from PIL import Image

a = np.asarray(Image.open(sys.argv[1]).convert('L'), np.float32) / 255
thr = float(sys.argv[2])
h, w = a.shape
print('columns (x: centroid y, first-last y above thr, mean luma inside)')
for x in range(30, 380, 20):
    col = a[:, x - 2:x + 3].mean(axis=1)
    ys = np.nonzero(col > thr)[0]
    if len(ys) == 0:
        print(f'x {x:3d}: none'); continue
    wts = col[ys]
    print(f'x {x:3d}: cy {float((ys * wts).sum() / wts.sum()):5.1f}  y {ys.min():3d}-{ys.max():3d}  luma {float(wts.mean()):.2f}')
print('rows of the hook (y: centroid x over x 330-470)')
for y in range(150, 310, 10):
    row = a[y - 2:y + 3, 330:470].mean(axis=0)
    xs = np.nonzero(row > thr)[0]
    if len(xs) == 0:
        print(f'y {y:3d}: none'); continue
    wts = row[xs]
    print(f'y {y:3d}: cx {330 + float((xs * wts).sum() / wts.sum()):5.1f}  x {330 + xs.min():3d}-{330 + xs.max():3d}  luma {float(wts.mean()):.2f}')
