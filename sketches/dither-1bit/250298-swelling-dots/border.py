"""The border in a flooded frame: the mean coverage of the first and last 8 columns and rows, ours against the gif.

  python sketches/dither-1bit/250298-swelling-dots/border.py [frame]
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
w = json.load(open(HERE / "wave.json"))
paper, ink_v = w["paper"] * 255, w["ink"] * 255
k = int(sys.argv[1]) if len(sys.argv) > 1 else 34
g = np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64)
o = np.asarray(Image.open(HERE / "renders" / ("frame_%03d.png" % k)).convert("L"), dtype=np.float64)
cg = np.clip((paper - g) / (paper - ink_v), 0, 1)
co = np.clip((paper - o) / (paper - ink_v), 0, 1)
for name, sl in (("left cols", (slice(None), slice(0, 8))), ("right cols", (slice(None), slice(-8, None))), ("top rows", (slice(0, 8), slice(None))), ("bottom rows", (slice(-8, None), slice(None)))):
    a, b = cg[sl], co[sl]
    ax = 0 if "cols" in name else 1
    print("%-11s gif %s" % (name, " ".join("%.2f" % v for v in a.mean(axis=ax))))
    print("%-11s ours %s" % ("", " ".join("%.2f" % v for v in b.mean(axis=ax))))
