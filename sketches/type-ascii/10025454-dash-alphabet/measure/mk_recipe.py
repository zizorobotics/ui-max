"""Save this piece as the template recipes/type-ascii/dash-alphabet.json, with its own files beside it.

    python sketches/type-ascii/10025454-dash-alphabet/measure/mk_recipe.py
"""
import json
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
ROOT = PIECE.parent.parent.parent
NAME = "dash-alphabet"
OUT = ROOT / "recipes" / "type-ascii"
OWN = OUT / NAME

doc = json.load(open(PIECE / "piece.json"))
metrics = json.load(open(PIECE / "renders" / "metrics.json"))
sims = {k: round(float(v["sim"]), 3) for k, v in metrics.items() if isinstance(v, dict) and "sim" in v and v["sim"] == v["sim"]}
sims = {"overall": round(float(metrics["overall"]), 3), **sims}
doc["recipe"] = {
    "family": "type-ascii",
    "vibe": ["type as matter", "noir line"],
    "origin": "bot-made",
    "by": "type-as-matter-2",
    "reference": "arena-10025454",
    "note": ("An alphabet made of one slanted dash (Apeloig, De la Lorraine - Elastique, one video frame): every letter is "
             "an 11 x 9 bitmap of dashes on a fixed lattice (9.698 x 22.17 px, every 12th column a gutter), lit full where "
             "the letter is and at a fifth elsewhere in its cell, drawn by plugins/system/mark-grid (one grid per letter "
             "row, the tones as 20 levels). The alphabet is elastic: each letter's lattice scales on its own while the dash "
             "keeps its size, so in this frame A is squeezed across (6.03 x 27.6) and B and C are blown up (50.8 x 63.3, "
             "42.85 x 54.6) until only a few of their dashes fall inside their cells: three more grids. The tones were read "
             "off the frame (measure/cells.py, measure/abc.py) and mapped through 1.222 t^1.235 (a blurred dash's mean to "
             "its level). For a new frame or word: re-measure the lattice, or sample a set word with `sample: \"@layer\"`."),
    "verified": "2026-11-09",
    "metrics": sims,
    "rounds": 4,
    "derivedFrom": None,
}
OWN.mkdir(parents=True, exist_ok=True)
(OWN / "measure").mkdir(exist_ok=True)
shutil.copy(PIECE / "build.py", OWN / "build.py")
for f in ["cells.py", "abc.py", "grid.py", "dash.py", "levels.py", "cells.json", "abc.json"]:
    shutil.copy(HERE / f, OWN / "measure" / f)
json.dump(doc, open(OUT / f"{NAME}.json", "w"), indent=1)
print("wrote", OUT / f"{NAME}.json", "and", OWN, sims)
