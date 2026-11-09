"""Measures of arena-2034792 (the bison) for the bison-ridge piece: is the animation a permutation of the first frame's
pixels, and along which axis?

  python sketches/dither-1bit/2034792-bison-ridge/measure.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
N = 306
ink = lambda i: np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("L")) < 128
f0 = ink(0)
H, W = f0.shape
print("size", W, H, "ink share frame 0", round(float(f0.mean()), 4))
for i in (1, 10, 50, 100, 150, 200, 305):
    fi = ink(i)
    col = np.abs(fi.sum(0) - f0.sum(0))
    row = np.abs(fi.sum(1) - f0.sum(1))
    print(f"frame {i:3d}: ink {fi.mean():.4f}  column counts differ in {int((col > 0).sum())} of {W} (max {int(col.max())}),"
          f" row counts differ in {int((row > 0).sum())} of {H} (max {int(row.max())}), pixels changed {float((fi != f0).mean()):.4f}")

# the colours present
im = np.array(Image.open(HERE / "ref" / "f000.png").convert("RGB")).reshape(-1, 3)
u, c = np.unique(im, axis=0, return_counts=True)
print("colours frame 0:", [("#%02x%02x%02x" % tuple(x), int(n)) for x, n in zip(u, c)])
im = np.array(Image.open(HERE / "ref" / "f305.png").convert("RGB")).reshape(-1, 3)
u, c = np.unique(im, axis=0, return_counts=True)
print("colours frame 305:", [("#%02x%02x%02x" % tuple(x), int(n)) for x, n in zip(u, c)])
