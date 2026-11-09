"""Is each frame of the bison gif frame 0 with every column rolled (shifted down by d(x), wrapping)? For each column and
each sampled frame, the roll that best matches, and how many pixels that roll explains.

  python sketches/dither-1bit/2034792-bison-ridge/roll.py            prints the fit; writes rolls.json (d per column per frame)
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ink = lambda i: (np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("L")) < 128)
f0 = ink(0)
H, W = f0.shape
OFFS = np.arange(-300, 301)
# every roll of every column of frame 0: R[o][y, x] = f0[(y - o) % H, x]
rolled = np.stack([np.roll(f0, o, axis=0) for o in OFFS])          # (601, H, W)
frames = list(range(0, 306, 6)) + [305]
table = {}
for i in frames:
    fi = ink(i)
    agree = (rolled == fi[None]).mean(1)                            # (601, W): share of the column explained by each roll
    best = agree.argmax(0)
    d = OFFS[best]
    explained = agree[best, np.arange(W)]
    table[i] = d.tolist()
    if i % 30 == 0 or i == 305:
        print(f"frame {i:3d}: rolls explain {explained.mean():.4f} of pixels (worst column {explained.min():.3f});"
              f" d range {int(d.min())}..{int(d.max())}; first columns {d[100:110].tolist()}")
(HERE / "rolls.json").write_text(json.dumps({"frames": frames, "d": table}), encoding="utf-8")
d = np.array(table[305])
print("final profile every 20 columns:", d[::20].tolist())
