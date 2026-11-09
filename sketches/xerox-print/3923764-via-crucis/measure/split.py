"""Split the traced white line work of arena-3923764 (measure/all.path, from tools/trace.py on measure/field.png) into
the loose threads (long, smooth, bright: real thread lying on the copy) and the printed stitches (short dashes and
dotted runs: the stitched drawing as the copier saw it). Writes ../threads.path and ../stitches.path (SVG path data).
Run: python sketches/xerox-print/3923764-via-crucis/measure/split.py [min_len] [min_bright]
"""
import os
import re
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '3923764-maria-lai-via-crucis-di-ulassai-1981', 'original.png')
min_len = float(sys.argv[1]) if len(sys.argv) > 1 else 60.0
min_bright = float(sys.argv[2]) if len(sys.argv) > 2 else 175.0
g = np.asarray(Image.open(REF).convert('L')).astype(np.float64)
H, W = g.shape
text = open(os.path.join(HERE, 'all.path')).read()
chains = [c.strip() for c in re.split(r'(?=M)', text) if c.strip()]


def parse(c):
    nums = [float(v) for v in re.findall(r'-?\d+(?:\.\d+)?', c)]
    return np.array(nums).reshape(-1, 2), c.rstrip().endswith('Z')


def bright(pts):
    # the line's brightness: the max of a 3 x 3 neighbourhood at points every ~2 px along it
    vals = []
    for a, b in zip(pts[:-1], pts[1:]):
        n = max(1, int(np.hypot(*(b - a)) / 2))
        for t in np.linspace(0, 1, n, endpoint=False):
            x, y = a + (b - a) * t
            xi, yi = int(x), int(y)
            if 1 <= xi < W - 1 and 1 <= yi < H - 1:
                vals.append(g[yi - 1:yi + 2, xi - 1:xi + 2].max())
    return float(np.median(vals)) if vals else 0.0


threads, stitches, stats = [], [], []
for c in chains:
    pts, closed = parse(c)
    if len(pts) < 2:
        continue
    seg = np.hypot(*(pts[1:] - pts[:-1]).T)
    L = float(seg.sum())
    br = bright(pts)
    # wiggle: how much the chain turns per px (dotted runs zigzag at every stitch)
    if len(pts) > 2:
        d = pts[1:] - pts[:-1]
        ang = np.arctan2(d[:, 1], d[:, 0])
        turn = np.abs(np.angle(np.exp(1j * np.diff(ang))))
        wig = float(turn.sum() / max(L, 1e-6))
    else:
        wig = 0.0
    stats.append((L, br, wig))
    # a thread: long, smooth and bright; or a short piece between crossings that is very bright and smooth
    is_thread = (L >= min_len and br >= min_bright and wig < 0.08) or (L >= 12 and br >= 200 and wig < 0.1) \
        or (L >= 14 and br >= 186 and wig < 0.035)
    (threads if is_thread else stitches).append(c)

s = np.array(stats)
print('chains', len(s), 'length p50/p90', np.percentile(s[:, 0], [50, 90]).round(1), 'bright p10/p50/p90',
      np.percentile(s[:, 1], [10, 50, 90]).round(1), 'wiggle p50/p90', np.percentile(s[:, 2], [50, 90]).round(3))
long = s[s[:, 0] >= min_len]
print('long chains', len(long), 'bright p10/p50/p90', np.percentile(long[:, 1], [10, 50, 90]).round(1),
      'wiggle p10/p50/p90', np.percentile(long[:, 2], [10, 50, 90]).round(3))
print('threads', len(threads), 'length', round(sum(parse(c)[0].shape[0] for c in threads)), 'points; stitches', len(stitches))
from PIL import ImageDraw
sheet = Image.new('RGB', (W // 2, H // 2), (0, 0, 0))
dr = ImageDraw.Draw(sheet)
for group, col in ((stitches, (150, 150, 150)), (threads, (255, 80, 60))):
    for c in group:
        pts, _ = parse(c)
        dr.line([(float(x) / 2, float(y) / 2) for x, y in pts], fill=col, width=1)
sheet.save(os.path.join(HERE, 'split_check.png'))
open(os.path.join(HERE, '..', 'threads.path'), 'w').write('\n'.join(threads) + '\n')
open(os.path.join(HERE, '..', 'stitches.path'), 'w').write('\n'.join(stitches) + '\n')
