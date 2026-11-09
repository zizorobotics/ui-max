"""Write piece.json for arena-10025454 from measure/cells.json (the lattice and every dash's tone, read off the frame).

Three letter rows, each one system/mark-grid of 95 x 9 slanted dashes; the tones are written as 20 levels
('0'-'9', 'a'-'j'). Lattice positions in cells.json are pixel indices: +0.5 makes them document px.

    python sketches/type-ascii/10025454-dash-alphabet/build.py [--gain 1.08] [--w 4.2] [--h 19.5] [--lean 5.2] [--edge 2]
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
argv = sys.argv[1:]


def opt(name, default):
    return float(argv[argv.index(name) + 1]) if name in argv else default


GAIN = opt("--gain", 1.08)
W = opt("--w", 4.2)
H = opt("--h", 19.5)
LEAN = opt("--lean", 5.2)
EDGE = opt("--edge", 2.0)
PY = opt("--py", 22.17)
TOPS = [float(v) for v in argv[argv.index("--tops") + 1].split(",")] if "--tops" in argv else [47.6, 259.9, 471.0]
LEVELS = "0123456789abcdefghij"
CURVE = [float(v) for v in argv[argv.index("--curve") + 1].split(",")] if "--curve" in argv else None
ELASTIC = "--rigid" not in argv

C = json.load(open(HERE / "measure/cells.json"))
ABC = json.load(open(HERE / "measure/abc.json"))
legend = {ch: round(i / (len(LEVELS) - 1), 4) for i, ch in enumerate(LEVELS)}
systems = {}
for r in range(3):
    rows = []
    for k in range(9):
        line = ""
        for j, t in enumerate(C["tones"][r][k]):
            if j in C["empty"] or (ELASTIC and r == 0 and j < 36):
                # a gutter, or a cell of A, B, C: those three are drawn on their own stretched lattices below
                line += "."
                continue
            # the tone read off the frame is a mean over the dash's middle (blurred); a curve through two anchors maps
            # it to the dash's level: a bright dash's 0.85 to full white, a dim dash's 0.17 to the frame's #232323
            v = min(1.0, CURVE[0] * max(t, 0.0) ** CURVE[1]) if CURVE else min(1.0, t * GAIN)
            line += LEVELS[round(v * (len(LEVELS) - 1))]
        rows.append(line)
    systems[f"row{r + 1}"] = {
        "type": "markGrid",
        "origin": [round(C["x0"] + 0.5, 3), round(TOPS[r] + 0.5 + PY / 2, 3)],
        "pitch": [C["px"], PY],
        "rows": rows,
        "legend": legend,
        "mark": {"shape": "dash", "size": [W, H], "lean": LEAN},
        "edge": EDGE,
        "ink": "#ffffff",
    }


def level(t):
    v = min(1.0, CURVE[0] * max(t, 0.0) ** CURVE[1]) if CURVE else min(1.0, t * GAIN)
    return LEVELS[round(v * (len(LEVELS) - 1))]


if ELASTIC:
    # the alphabet is elastic: each letter's lattice scales on its own, the dash keeps its size. In this frame A is
    # squeezed across (pitch 6.03 x 27.6, eight rows show), B and C are blown up (50.8 x 63.3 and 42.85 x 54.6) so far
    # that only a few dashes of each fall inside their cells (measure/abc.py: the dashes' centres)
    A = ABC["A"]
    stretched = {
        "A": ([25.5, 57.1], [6.03, 27.6], ["".join(level(t) for t in line) for line in A["tones"]]),
        "B": ([141.6, 58.5], [50.8, 63.3], ["jjjj", "jjj.", "jjj.", "jjj."]),
        "C": ([258.1, 58.7], [42.85, 54.6], ["..j", ".jj", "jjj", "jjj"]),
    }
    for name, (origin, pitch, rows) in stretched.items():
        systems[f"letter{name}"] = {"type": "markGrid", "origin": origin, "pitch": pitch, "rows": rows, "legend": legend,
                                    "mark": {"shape": "dash", "size": [W, H], "lean": LEAN}, "edge": EDGE, "ink": "#ffffff"}
doc = {
    "name": "dash-alphabet",
    "ref": "arena-10025454",
    "label": ("letters made of what they are printed with: plugins/system/mark-grid lights one slanted dash per cell of a "
              "fixed 95 x 9 lattice per letter row, each cell's tone read off the frame (dim where no letter is)"),
    "source": [
        "reference: the dash lattice (pitch 9.698 x 22.17 px, every 12th column a gutter) and every dash's tone, read off "
        "the video frame (measure/cells.py): the alphabet A-X as 24 bitmaps of 11 x 9 dashes, the forming A, B, C as they stand"
    ],
    "width": 960,
    "height": 720,
    "fps": 25,
    "loop": 1,
    "seed": 10025454,
    "background": "#000000",
    "plugins": ["system/mark-grid"],
    "systems": systems,
    "display": {"flat": True},
}
json.dump(doc, open(HERE / "piece.json", "w"), indent=1)
print("wrote piece.json:", len(systems), "grids,", sum(len(s["rows"][0]) * 9 for s in systems.values()), "cells")
