"""Prints a window of the gif's cells (cells.npy from measure.py) as text: '#' ink, '.' paper.

  python sketches/dither-1bit/14871647-bayer-torus/show_cells.py FRAME ROW0 ROW1 COL0 COL1
"""
import sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
cells = np.load(HERE / "cells.npy")
f, r0, r1, c0, c1 = (int(a) for a in sys.argv[1:6])
print("frame", f, "rows", r0, "-", r1 - 1, "cols", c0, "-", c1 - 1, "of", cells.shape)
print("     " + "".join(str((c // 10) % 10) for c in range(c0, c1)))
print("     " + "".join(str(c % 10) for c in range(c0, c1)))
for r in range(r0, r1):
    print("%4d " % r + "".join("#" if v else "." for v in cells[f, r, c0:c1]))
