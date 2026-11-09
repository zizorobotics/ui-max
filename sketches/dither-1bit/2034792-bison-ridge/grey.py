"""The gif's grey (#333333) shimmer: where on the ink do the grey pixels sit, and how many stay put from frame to frame?

  python sketches/dither-1bit/2034792-bison-ridge/grey.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
rgb = lambda i: np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("RGB")).astype(int)
for i in (0, 1, 150, 304):
    a = rgb(i)
    grey = (a == 51).all(2)
    black = (a == 0).all(2)
    white = (a == 255).all(2)
    pad = np.pad(white, 1)
    nb_white = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    up_white = pad[:-2, 1:-1]
    down_white = pad[2:, 1:-1]
    side_white = pad[1:-1, :-2] | pad[1:-1, 2:]
    ink = grey | black
    print(f"frame {i}: grey {grey.sum()} of ink {ink.sum()} ({grey.sum() / ink.sum():.3f});"
          f" P(grey | ink with a white neighbour) {grey[nb_white].sum() / max(1, ink[nb_white].sum()):.3f},"
          f" P(grey | ink inside) {grey[~nb_white].sum() / max(1, ink[~nb_white].sum()):.3f};"
          f" white above {grey[up_white].sum() / max(1, ink[up_white].sum()):.3f}, below {grey[down_white].sum() / max(1, ink[down_white].sum()):.3f},"
          f" beside {grey[side_white].sum() / max(1, ink[side_white].sum()):.3f}")
g = [(rgb(i) == 51).all(2) for i in (100, 101, 102)]
print("grey staying 100 -> 101:", int((g[0] & g[1]).sum()), "of", int(g[0].sum()), "; 100 -> 102:", int((g[0] & g[2]).sum()))
