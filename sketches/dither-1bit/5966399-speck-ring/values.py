"""The exact grey values in a captured frame against the gif's frame (are ink and paper 23 and 232 exactly?).

  python sketches/dither-1bit/5966399-speck-ring/values.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
for name in (HERE / "renders" / "frame_000.png", HERE / "ref" / "f00.png"):
    a = np.asarray(Image.open(name).convert("RGB"))
    v, c = np.unique(a.reshape(-1, 3), axis=0, return_counts=True)
    o = np.argsort(-c)[:6]
    print(name.name, " ".join("%s:%.4f" % (tuple(int(x) for x in v[i]), c[i] / c.sum()) for i in o))
