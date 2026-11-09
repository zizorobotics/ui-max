"""Row and column profiles of arena-10025454's frame: where the dash rows, the letter rows and the cell gutters lie.

    python sketches/type-ascii/10025454-dash-alphabet/measure/profile.py rows x0 x1      (mean luma per y over x0..x1)
    python sketches/type-ascii/10025454-dash-alphabet/measure/profile.py cols y0 y1      (mean luma per x over y0..y1)
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/10025454-de-la-lorraine-lastique/preview.jpg"
L = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float64) @ np.array([0.2126, 0.7152, 0.0722]) / 255.0
a = sys.argv[1:]
mode, lo, hi = a[0], int(a[1]), int(a[2])
if mode == "rows":
    p = L[:, lo:hi].mean(1)
else:
    p = L[lo:hi, :].mean(0)
line = []
for i, v in enumerate(p):
    line.append(f"{i}:{v:.2f}")
    if len(line) == 12:
        print("  ".join(line))
        line = []
if line:
    print("  ".join(line))
