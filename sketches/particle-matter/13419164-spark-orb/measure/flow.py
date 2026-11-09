"""Block-matching flow between gif frames f and f+d about a centre; prints the spin sense per ring.
python flow.py <gif> <f> <d> <cx> <cy>
z = r x v with image y down: positive = clockwise on screen."""
import sys
import numpy as np
from PIL import Image

gif, f0, d, cx, cy = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5])
im = Image.open(gif)
def frame(k):
    im.seek(k)
    return np.asarray(im.convert('L'), np.float32) / 255
a, b = frame(f0), frame(f0 + d)
h, w = a.shape
B, S = 16, 10
rows = []
for y in range(S, h - B - S, B):
    for x in range(S, w - B - S, B):
        blk = a[y:y + B, x:x + B]
        if blk.std() < 0.06 or blk.mean() < 0.08:
            continue
        best, bv = None, 1e9
        for dy in range(-S, S + 1):
            for dx in range(-S, S + 1):
                c = b[y + dy:y + dy + B, x + dx:x + dx + B]
                e = float(np.mean((c - blk) ** 2))
                if e < bv:
                    bv, best = e, (dx, dy)
        rx, ry = x + B / 2 - cx, y + B / 2 - cy
        r = np.hypot(rx, ry)
        vx, vy = best
        z = (rx * vy - ry * vx) / max(r, 1)
        rows.append((r, z, vx, vy))
rows = np.array(rows)
print('blocks', len(rows))
for lo in range(0, 300, 50):
    m = (rows[:, 0] >= lo) & (rows[:, 0] < lo + 50)
    if m.sum():
        print(f'r {lo:3d}-{lo + 50:3d}: n {int(m.sum()):3d}  tangential px/frame {rows[m, 1].mean() / d:+.2f}  mean v ({rows[m, 2].mean() / d:+.2f}, {rows[m, 3].mean() / d:+.2f})')
