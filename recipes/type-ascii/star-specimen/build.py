"""Write piece.json for arena-11579709 from measure/letters.json (every star, found by correlation, on its letter's
own lattice) through plugins/system/mark-grid: one grid of star outlines per connected group of stars (16: O and G
fall in two parts each), over a barely whiter cell behind each letter.

Positions in letters.json are pixel indices: +0.5 makes them document px. The groups' rows are on a half-pitch grid
with every star on even cells (no half steps), so they are condensed to the full pitch.

    python sketches/type-ascii/11579709-star-specimen/build.py [--ink "#444444"] [--stroke 1.2] [--span 1.0] [--margin 20]
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
argv = sys.argv[1:]


def opt(name, default, cast=float):
    return cast(argv[argv.index(name) + 1]) if name in argv else default


INK = opt("--ink", "#444444", str)
STROKE = opt("--stroke", 1.2)
SPAN = opt("--span", 1.0)          # the star's tip-to-tip span in pitches (1: neighbours touch tip to tip)
MARGIN = opt("--margin", 20.0)     # the letter cell past its outer stars' centres, px
EDGE = opt("--edge", 1.0)
WAIST = opt("--waist", 0.33)       # the star's narrowest point on its diagonal (share of the half span): 0.33 by correlation
GROUND = opt("--ground", "#f9f8f6", str)
CELL = opt("--cell", "#fcf8f7", str)
# groups that are one letter (the O's two parts, the G's two parts) share one cell
LETTERS = [[0], [1], [2, 3], [4, 5], [6], [7], [8], [9], [10], [11], [12], [13], [14], [15]]

J = json.load(open(HERE / "measure/letters.json"))
P = J["pitch"]
systems = {}
boxes = []
for li, members in enumerate(LETTERS):
    xs, ys = [], []
    for gi in members:
        g = J["letters"][gi]
        rows = [r[0::2] for r in g["rows"][0::2]]
        assert all(set(r[1::2]) <= {"."} for r in g["rows"]) and all(set(r) <= {"."} for r in g["rows"][1::2]), "a half step"
        ox, oy = g["origin"][0] + 0.5, g["origin"][1] + 0.5
        systems[f"stars{gi}"] = {
            "type": "markGrid",
            "origin": [round(ox, 3), round(oy, 3)],
            "pitch": [P, P],
            "rows": rows,
            "legend": {"#": 1},
            "mark": {"shape": "star", "size": [round(P * SPAN, 3)] * 2, "stroke": STROKE, "waist": WAIST},
            "edge": EDGE,
            "ink": INK,
        }
        for k, r in enumerate(rows):
            for j, ch in enumerate(r):
                if ch == "#":
                    xs.append(ox + j * P)
                    ys.append(oy + k * P)
    boxes.append({"shape": "box", "rect": [round(min(xs) - MARGIN, 2), round(min(ys) - MARGIN, 2),
                                           round(max(xs) - min(xs) + 2 * MARGIN, 2), round(max(ys) - min(ys) + 2 * MARGIN, 2)],
                  "fill": CELL})
doc = {
    "name": "star-specimen",
    "ref": "arena-11579709",
    "label": ("a pixel face whose only pixel is a star outline: plugins/system/mark-grid stamps one concave four-point star "
              "per lit cell, touching tip to tip, each letter on its own lattice (285 stars found by correlation)"),
    "source": [
        "reference: every star's centre, found by correlating the picture with a star outline (measure/stars.py), and each "
        "letter's lattice (pitch 19.89 px, a phase per letter: measure/letters.py)"
    ],
    "width": 1280,
    "height": 853,
    "fps": 25,
    "loop": 1,
    "seed": 11579709,
    "background": GROUND,
    "plugins": ["system/mark-grid"],
    "systems": {"cells": {"type": "shape", "gamma": "srgb", "shapes": boxes}, **systems},
    "display": {"flat": True},
}
json.dump(doc, open(HERE / "piece.json", "w"), indent=1)
print("wrote piece.json:", len(systems), "star grids,", len(boxes), "cells, pitch", P)
