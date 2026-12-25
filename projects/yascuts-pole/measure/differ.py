# Two pictures of the same thing, set against each other: how far apart, in steps of 255, and a picture of where
# (the difference, amplified).
#   python differ.py <a.png> <b.png> [--out diff.png] [--gain 16] [--crop x,y,w,h]
import sys
import numpy as np
from PIL import Image

args = sys.argv[1:]
opt = {'--out': None, '--gain': '16', '--crop': None}
for k in list(opt):
    if k in args: i = args.index(k); opt[k] = args[i + 1]; del args[i:i + 2]
a, b = (np.asarray(Image.open(f).convert('RGB'), np.float64) for f in args[:2])
h, w = min(a.shape[0], b.shape[0]), min(a.shape[1], b.shape[1]); a, b = a[:h, :w], b[:h, :w]
if opt['--crop']: x, y, cw, ch = (int(v) for v in opt['--crop'].split(',')); a, b = a[y:y + ch, x:x + cw], b[y:y + ch, x:x + cw]
d = np.abs(a - b); s = (a - b).reshape(-1, 3).mean(0)
print(f'{a.shape[1]} x {a.shape[0]}: mean {d.mean():.2f}   95th {np.percentile(d, 95):.1f}   99.9th {np.percentile(d, 99.9):.1f}   worst {d.max():.0f}   lean r {s[0]:+.2f} g {s[1]:+.2f} b {s[2]:+.2f}')
if opt['--out']:
    Image.fromarray(np.clip(d * float(opt['--gain']), 0, 255).astype(np.uint8)).save(opt['--out']); print('wrote', opt['--out'])
