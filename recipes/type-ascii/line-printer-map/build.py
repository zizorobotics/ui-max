"""Write piece.json for arena-1092219 from grid.json (transcribe.py): a line printer typing a map.

    python sketches/type-ascii/1092219-line-printer-map/build.py

The map is ONE glyphs system: the 50 transcribed rows as lines of monospace text, fitted to the grid's ink box (the
first column's dot on a straight line through the 50 measured baselines, the 45th column's dot); every glyph then
carries an offset: its row's distance from that line (the paper feed is uneven: 9.0-11.1 px between rows), the sheet's
skew, and its own strike jitter (the cell's ink centroid against its character's, transcribed). The printer's # is an
oblique heavy strike: a lean on every #. The legend is four lines typed on their measured boxes. Ink is coverage
(white on black) laid on the sheet by `paper`: cream tone, a ribbon's dry, uneven strike, the scan's noise.
"""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PITCH = 6.682
DOT_W, DOT_H = 3.2, 3.3             # a dot's ink box in the reference (px)
FONT = '400 48px "MS Gothic", "Lucida Console", monospace'   # a thin monospace gothic with a plain zero
LINE_HEIGHT = 1.26                   # x font size: sets the glyphs' height once the box fixes the 50 rows' span
SPACING = 6                          # font px between glyphs: the box keeps the pitch, so this narrows every glyph
GROW = -0.12                         # px: MS Gothic's strokes thinned to the ribbon's 1 px
X_OPACITY = 0.8                      # MS Gothic's X pools ink where its arms cross; the printer's X is light there
DOT = [2.2, 2.3]                     # the printer's full stop: a small square strike (px, before the print's softness)
HASH = {"r": [1.4, 3.3], "rotate": 22, "opacity": 0.75}   # its # at this size: one oblique strike

grid = json.loads((HERE / "grid.json").read_text(encoding="utf-8"))
rows = grid["rows"]
n = len(rows)
L = np.arange(n)
yb = np.array([r["y"] for r in rows])
c, a = np.polyfit(L, yb, 1)          # baselines on a straight line, and each row's distance from it
x0 = np.array([r["x0"] for r in rows])
xm = float(x0.mean())
cols = len(rows[0]["text"])

overrides, strikes = [], []
r2 = lambda v: round(float(v), 2)
for r, row in enumerate(rows):
    for k, ch in enumerate(row["text"]):
        if ch in ".#":                   # typed as strikes below; the glyph keeps its place in the monospace frame
            overrides.append({"opacity": 0})
            at = [r2(row["ax"][k]), r2(row["ay"][k])]
            strikes.append({"shape": "box", "at": at, "size": DOT} if ch == "." else
                           {"shape": "ellipse", "at": at, "r": HASH["r"], "rotate": HASH["rotate"], "opacity": HASH["opacity"]})
            continue
        o = {"offset": [r2(x0[r] - xm + row["dx"][k]), r2(yb[r] - (a + c * r) + row["dy"][k])]}
        if ch == "X":
            o["opacity"] = X_OPACITY
        overrides.append(o)

common = {"type": "glyphs", "font": FONT, "kerning": False, "color": "#ffffff", "letterSpacing": SPACING, "grow": GROW}
systems = {
    "map": {**common, "text": "\n".join(r["text"] for r in rows),
            "lineHeight": LINE_HEIGHT,
            "box": [r2(xm - DOT_W / 2), r2(a - DOT_H), r2(xm + (cols - 1) * PITCH + DOT_W / 2), r2(a + c * (n - 1))],
            "glyphs": overrides},
    "strikes": {"type": "shape", "fill": "#ffffff", "feather": 0.35, "shapes": strikes},
}
legend = [
    ("PCT 1&2 CANADIAN", [18.89, 10.86, 125.11, 18.24]),
    ("CLASS 1    SYMBOL 0   LIMITS 0    TO 10", [18.78, 31.8, 278.19, 39.3]),
    ("CLASS 2    SYMBOL X   LIMITS 10   TO 20", [18.71, 42.8, 278.17, 50.3]),
    ("CLASS 3    SYMBOL #   LIMITS 20   TO 35.0003", [18.71, 51.8, 311.25, 59.4]),
]
for i, (text, box) in enumerate(legend):
    systems[f"legend{i + 1}"] = {**common, "text": text, "box": box}

doc = {
    "name": "1092219-line-printer-map",
    "ref": "arena-1092219",
    "label": "a character grid read off the scan (k-means over 2250 cells) and typed back as one box-fitted glyphs system, each strike offset by its row's paper feed and its own jitter",
    "source": ["reference: the character in each of the 45 x 50 cells (transcribe.py: k-means over the cells' ink, clusters named by eye), each row's baseline, each strike's offset and each full stop's and #'s ink centroid; the legend's words and their ink boxes"],
    "width": 336, "height": 640, "fps": 30, "loop": 30, "seed": 1092219,
    "background": [0, 0, 0],
    "systems": systems,
    "post": [["paper", {"tone": "#f0eadf", "ink": "#1a1816", "density": 1, "bleed": 0.25, "dry": 0.3, "fibre": 0,
                        "mottle": 0.5, "vignette": 0, "noise": 0.012, "seed": 1092219}],
             ["blur", {"radius": 0.2}]],
    "display": {"flat": True},
}
(HERE / "piece.json").write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
print(f"piece.json: {n} rows x {cols} cols, {len(overrides)} glyph offsets; baselines {a:.2f} + {c:.3f} * row; x0 mean {xm:.2f}")
