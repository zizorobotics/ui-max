"""Is the gif's grain laid on 2 x 2 blocks? Correlation of the grain residual within pixel pairs (2k, 2k+1) against
across pairs (2k+1, 2k+2), per channel and for the mono part, along x and y; and the gif's palette size.
python sketches/chroma-field/4000934-rhum-scan/measure/grid2.py [frames folder]
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
folder = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'gif'
files = sorted(folder.glob('*.png'))[:29]
acc = {}
for fp in files:
    img = Image.open(fp).convert('RGB')
    a = np.asarray(img).astype(np.float64)
    b = np.asarray(img.filter(ImageFilter.GaussianBlur(4))).astype(np.float64)
    r = (a - b)[8:-8, 8:-8]
    chans = {'r': r[..., 0], 'g': r[..., 1], 'b': r[..., 2], 'mono': r.mean(-1)}
    for name, c in chans.items():
        for ax in ('x', 'y'):
            for ph in (0, 1):
                if ax == 'x':
                    u, v = c[:, ph:-1:2], c[:, ph + 1::2]
                else:
                    u, v = c[ph:-1:2, :], c[ph + 1::2, :]
                n = min(u.shape[0], v.shape[0]), min(u.shape[1], v.shape[1])
                u, v = u[:n[0], :n[1]].ravel(), v[:n[0], :n[1]].ravel()
                acc.setdefault((name, ax, ph), []).append(np.corrcoef(u, v)[0, 1])
for name in ('r', 'g', 'b', 'mono'):
    print('%-5s x: pairs from even %.2f, from odd %.2f   y: from even %.2f, from odd %.2f' % (
        name, np.mean(acc[(name, 'x', 0)]), np.mean(acc[(name, 'x', 1)]), np.mean(acc[(name, 'y', 0)]), np.mean(acc[(name, 'y', 1)])))
first = Image.open(files[0]).convert('RGB')
print('distinct colours in frame 0:', len(set(map(tuple, np.asarray(first).reshape(-1, 3)))))
