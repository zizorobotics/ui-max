"""Save this piece as the template recipes/type-ascii/star-specimen.json, with its own files beside it.

    python sketches/type-ascii/11579709-star-specimen/measure/mk_recipe.py
"""
import json
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
ROOT = PIECE.parent.parent.parent
NAME = "star-specimen"
OUT = ROOT / "recipes" / "type-ascii"
OWN = OUT / NAME

doc = json.load(open(PIECE / "piece.json"))
metrics = json.load(open(PIECE / "renders" / "metrics.json"))
sims = {k: round(float(v["sim"]), 3) for k, v in metrics.items() if isinstance(v, dict) and "sim" in v and v["sim"] == v["sim"]}
sims = {"overall": round(float(metrics["overall"]), 3), **sims}
doc["recipe"] = {
    "family": "type-ascii",
    "vibe": ["type as matter", "flat editorial"],
    "origin": "bot-made",
    "by": "type-as-matter-2",
    "reference": "arena-11579709",
    "note": ("A type specimen (LEO GEMINI ARIES) in a pixel face whose only pixel is a star outline: one concave "
             "four-point star (waist 0.33 of its half span, 1.35 px line, #5c5c5c) per lit cell, touching its neighbours "
             "tip to tip, drawn by plugins/system/mark-grid; each letter on its own lattice (pitch 19.89 px, a phase per "
             "letter), over a barely whiter cell (#fcf8f7 on #f9f8f6). The 285 stars were found by correlating the picture "
             "with the plugin's own star (measure/stars.py, which also picked the waist and span) and put on their letters' "
             "lattices (measure/letters.py). Another word in the same face: write its rows of '#' and '.', one system per "
             "letter or per word."),
    "verified": "2026-11-09",
    "metrics": sims,
    "rounds": 2,
    "derivedFrom": None,
}
OWN.mkdir(parents=True, exist_ok=True)
(OWN / "measure").mkdir(exist_ok=True)
shutil.copy(PIECE / "build.py", OWN / "build.py")
for f in ["stars.py", "letters.py", "lattice.py", "cells.py", "letters.json"]:
    shutil.copy(HERE / f, OWN / "measure" / f)
json.dump(doc, open(OUT / f"{NAME}.json", "w"), indent=1)
print("wrote", OUT / f"{NAME}.json", "and", OWN, sims)
