"""What the dots shader should draw on the left border at a frame (the same maths in numpy, the mirrored dots included),
against our capture and the gif, per 50-row band of columns 0-3; and the composite's dots near each edge.

  python sketches/dither-1bit/250298-swelling-dots/edgecheck.py [frame]
"""
import json
import re
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
k = int(sys.argv[1]) if len(sys.argv) > 1 else 34
src = (HERE / "dots.wgsl").read_text(encoding="utf-8")
P = np.array([[float(a), float(b)] for a, b in re.findall(r"vec2f\((-?[\d.]+), (-?[\d.]+)\)", src.split("const P")[1].split(");")[0])])
CURVE = np.array([float(v) for v in src.split("const CURVE")[1].split("(", 1)[1].split(");")[0].replace("\n", " ").split(",")])
pj = json.load(open(HERE / "piece.json"))["systems"]["dots"]["params"]
cx, cy, v = pj["centre"][0], pj["centre"][1], pj["speed"]
print("dots in the shader:", len(P), "with x < 0:", int((P[:, 0] < 0).sum()), "curve", len(CURVE))


def radius(dist):
    ph = (k - dist / v) * 4.0
    u = ph % len(CURVE)
    j = int(np.floor(u))
    return CURVE[j % len(CURVE)] * (1 - (u - j)) + CURVE[(j + 1) % len(CURVE)] * (u - j)


rad = np.array([radius(np.hypot(p[0] - cx, p[1] - cy)) for p in P])
w = json.load(open(HERE / "wave.json"))
paper, ink_v = w["paper"] * 255, w["ink"] * 255
g = np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64)
o = np.asarray(Image.open(HERE / "renders" / ("frame_%03d.png" % k)).convert("L"), dtype=np.float64)
cg = np.clip((paper - g) / (paper - ink_v), 0, 1)
co = np.clip((paper - o) / (paper - ink_v), 0, 1)
for y0 in range(0, 500, 50):
    cells = []
    for y in range(y0, y0 + 50):
        for x in range(0, 4):
            px, py = x + 0.5, y + 0.5
            d = np.hypot(P[:, 0] - px, P[:, 1] - py)
            cells.append(float((d < rad).any()))
    print("rows %3d-%3d: numpy %.2f  capture %.2f  gif %.2f" % (y0, y0 + 49, np.mean(cells), co[y0:y0 + 50, 0:4].mean(), cg[y0:y0 + 50, 0:4].mean()))
cen = np.array(json.load(open(HERE / "dots.json"))["centres"])
for name, dist in (("left", cen[:, 1]), ("right", 499 - cen[:, 1]), ("top", cen[:, 0]), ("bottom", 499 - cen[:, 0])):
    print("composite dots within 3 px of the %s edge: %d, 3-6 px: %d" % (name, int((dist < 3).sum()), int(((dist >= 3) & (dist < 6)).sum())))
