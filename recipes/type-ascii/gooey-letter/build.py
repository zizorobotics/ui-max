"""Write piece.json for arena-1515156 from the measurements in measure/.

measure/outline.json: the R's two contours (outer, counter) traced off the gif's frames at frame 0's place, pixel-index
coordinates (a pixel's centre at its index), so +0.5 makes them document px. measure/offsets.json: the R's drift per
frame from frame 0; the gif is a palindrome about frame 60 (frame 60 + j is frame 60 - j), so each pair is averaged.

Two processes, both fitted on the CPU against the gif's frames (measure/model.py):
  --mode goo   (default) the letter and the dots drawn white into a layer, blurred (sigma 6) and cut at 0.4: the
               classic gooey cut; it fits the necks best (3420 px differ in the band round the letter, against 4460)
  --mode smin  a shape field of the letter and the lattice's distance joined by a cubic smooth minimum (melt.wgsl)

    python sketches/type-ascii/1515156-beaded-r/build.py [--mode goo] [--sigma 6] [--level 0.4] [--r0 9] [--grow -1]

Order for a new letter: frames.py (the gif's frames), measure/track.py, measure/outline.py (the outline and the drift),
measure/model.py (writes measure/rfield.npy, the letter's distance, which --grow re-contours; and fits the fusion), then
this script.
"""
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "measure"))
from outline import march, simplify  # noqa: E402

argv = sys.argv[1:]


def opt(name, default):
    return float(argv[argv.index(name) + 1]) if name in argv else default


MODE = argv[argv.index("--mode") + 1] if "--mode" in argv else "goo"
K = opt("--k", 18.0)
RAD = opt("--r", 8.25)
SIGMA = opt("--sigma", 6.0)
LEVEL = opt("--level", 0.4)
R0 = opt("--r0", 9.0)
GROW = opt("--grow", -1.0)
EDGE = opt("--edge", 1.0)
PASSES = int(opt("--passes", 8))
PAPER = "#fbfbfc"

contours = json.load(open(HERE / "measure/outline.json"))
if MODE == "goo" and GROW != 0:
    # the letter before the blur: its traced outline moved GROW px along its normal (re-contoured on its distance)
    D0 = np.load(HERE / "measure/rfield.npy").astype(np.float64)
    pad = 48
    loops = [l for l in march(-D0, -GROW) if len(l) > 40]
    contours = [[[x - pad, y - pad] for x, y in simplify(l, 0.2)] for l in loops]
contours = [[[round(x + 0.5, 2), round(y + 0.5, 2)] for x, y in c] for c in contours]
offs = json.load(open(HERE / "measure/offsets.json"))
n = len(offs)
dx = [o["dx"] for o in offs]
dy = [o["dy"] for o in offs]
asym = max(max(abs(dx[60 + j] - dx[60 - j]), abs(dy[60 + j] - dy[60 - j])) for j in range(1, 60))
sx, sy = dx[:], dy[:]
for j in range(1, 60):
    sx[60 + j] = sx[60 - j] = 0.5 * (dx[60 + j] + dx[60 - j])
    sy[60 + j] = sy[60 - j] = 0.5 * (dy[60 + j] + dy[60 - j])
print(f"palindrome: largest pair difference {asym:.2f} px (averaged)")


def keys(vals):
    return {"driver": "keys", "over": "frame", "interp": "linear",
            "keys": [[i, round(v, 3)] for i, v in enumerate(vals)] + [[n, round(vals[0], 3)]]}


source = [
    "reference: the R's outline, traced off the gif's 120 frames (a low percentile of the letter's ink moved back by "
    "each frame's drift, so the fused dots drop out), measure/outline.py",
    "reference: the R's drift per frame (cross-correlation against that outline), measure/offsets.json",
]
if MODE == "goo":
    label = ("a gooey cut as data: the traced R and a 32 px dot grid drawn white into one layer, blurred (sigma 6) and "
             "cut at 0.4, so dots near the letter grow necks and let go as it drifts (fitted against smooth unions)")
    # post.blur's 9-tap kernel (taps 0, 1.3846 r, 3.2308 r) has sigma 1.69 r per pass; passes add in quadrature
    sigma1 = SIGMA / np.sqrt(PASSES) / 1.69
    systems = {
        "ink": {
            "type": "shape",
            "into": "ink",
            "fill": "#ffffff",
            "shapes": [
                {"id": "R", "shape": "polygon", "points": contours, "transform": {"translate": [keys(sx), keys(sy)]}},
                {"id": "dots", "shape": "circle", "at": [16, 16], "r": R0, "repeat": {"grid": [20, 20], "gap": 32}},
            ],
        },
        "goo": {
            "type": "finish",
            "src": "@ink",
            "post": [["blur", {"radius": round(float(sigma1), 4), "passes": PASSES}]],
            "into": "goo",
        },
        "cut": {
            "type": "shader",
            "blend": "opaque",
            "inputs": {"goo": "@goo"},
            "params": {"level": LEVEL, "edge": EDGE, "paper": 0.986, "ink": 0.0},
            "fs": "file:cut.wgsl",
        },
    }
else:
    label = ("two liquids: the R's traced outline as a shape field and the dot lattice's distance joined by a cubic "
             "smooth minimum, so every dot near an edge grows a neck to the letter and lets go as it drifts")
    systems = {
        "letter": {
            "type": "shape",
            "output": "field",
            "reach": 900,
            "into": "letter",
            "transform": {"translate": [keys(sx), keys(sy)]},
            "shapes": [{"shape": "polygon", "points": contours}],
        },
        "melt": {
            "type": "shader",
            "blend": "opaque",
            "inputs": {"letter": "@letter"},
            "params": {"origin": [16, 16], "pitch": 32, "r": RAD, "k": K, "paper": 0.986, "ink": 0.0},
            "fs": "file:melt.wgsl",
        },
    }
doc = {
    "name": "beaded-r",
    "ref": "arena-1515156",
    "label": label,
    "source": source,
    "width": 640,
    "height": 640,
    "fps": 33.333,
    "loop": n,
    "seed": 1515156,
    "background": PAPER,
    "systems": systems,
    "display": {"flat": True},
}
json.dump(doc, open(HERE / "piece.json", "w"), indent=1)
print("wrote piece.json:", MODE, sum(len(c) for c in contours), "outline points")
