"""Where each row of a column came from: for column X of frame F, the offset (rows) of the best-matching 15-row window in
frame 0, every 8 rows down the column. A roll shows one offset; a stretch a ramp; a fold a sign change.

  python sketches/dither-1bit/2034792-bison-ridge/shift.py 300 10
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
X, F = int(sys.argv[1]), int(sys.argv[2])
ink = lambda i: (np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("L")) < 128).astype(float)
a, b = ink(0), ink(F)
H = a.shape[0]
R = 7
out = []
for y in range(R, H - R, 8):
    win = b[y - R:y + R + 1, X - 2:X + 3]
    if win.sum() < 3 or win.sum() > win.size - 3:
        out.append((y, None, None))
        continue
    best, bo = -1, None
    for o in range(-200, 201):
        yy = y + o
        if yy - R < 0 or yy + R + 1 > H:
            continue
        ref = a[yy - R:yy + R + 1, X - 2:X + 3]
        s = (ref == win).mean()
        if s > best:
            best, bo = s, o
    out.append((y, bo, round(best, 2)))
print(f"column {X}, frame {F}: (row, source offset in frame 0, match)")
print(" ".join(f"{y}:{o}" + ("" if m is None or m > 0.9 else f"({m})") for y, o, m in out))
