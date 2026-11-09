"""One column of the bison gif over time: where its ink goes (a column-wise sort?).

  python sketches/dither-1bit/2034792-bison-ridge/column.py 300
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
X = int(sys.argv[1]) if len(sys.argv) > 1 else 300
FR = [0, 1, 2, 3, 5, 10, 20, 40, 80, 150, 305]


def col(i):
    a = np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("L"))[:, X]
    return a


for i in FR:
    c = col(i)
    ch = "".join("#" if v < 40 else ("+" if v < 128 else ".") for v in c)
    # print the column as 4 strips of 144 rows
    print(f"frame {i:3d}  ink {int((c < 128).sum())}")
    for k in range(0, len(ch), 144):
        print("   ", ch[k:k + 144])
