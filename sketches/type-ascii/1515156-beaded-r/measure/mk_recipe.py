"""Save this piece as the template recipes/type-ascii/gooey-letter.json, with its own files beside it.

    python sketches/type-ascii/1515156-beaded-r/measure/mk_recipe.py
"""
import json
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
ROOT = PIECE.parent.parent.parent
NAME = "gooey-letter"
OUT = ROOT / "recipes" / "type-ascii"
OWN = OUT / NAME

doc = json.load(open(PIECE / "piece.json"))
metrics = json.load(open(PIECE / "renders" / "metrics.json"))
sims = {k: round(float(v["sim"]), 3) for k, v in metrics.items() if isinstance(v, dict) and "sim" in v and v["sim"] == v["sim"]}
sims = {"overall": round(float(metrics["overall"]), 3), **sims}
doc["systems"]["cut"]["fs"] = f"file:{NAME}/cut.wgsl"
doc["recipe"] = {
    "family": "type-ascii",
    "vibe": ["type as matter", "1-bit & stipple"],
    "origin": "bot-made",
    "by": "type-as-matter-2",
    "reference": "arena-1515156",
    "note": ("A letter that melts into a dot grid like two liquids: the letter and a 32 px grid of dots are drawn white "
             "into one layer (a shape system), blurred (post blur, sigma 6 as 8 passes) and cut at 0.4 by a shader whose "
             "edge is one pixel wide wherever the blur is shallow (cut.wgsl: the distance to the level from the "
             "gradient), so every dot near an edge grows a neck to the letter and lets go as the letter drifts. Fitted "
             "on the CPU against the gif's frames (measure/model.py): the blur-and-cut beat every smooth minimum of two "
             "distance fields (cubic, quadratic, exponential, root) by a quarter of the differing pixels round the "
             "letter. The R's outline is traced off the gif's own frames (measure/outline.py: a low percentile of the "
             "letter's ink moved back by each frame's drift, so the fused dots drop out) and keyed per frame by its "
             "drift (a palindrome about frame 60). Another letter: a polygon from boxes or glyphs into the same layer."),
    "verified": "2026-11-09",
    "metrics": sims,
    "rounds": 5,
    "derivedFrom": None,
}
OWN.mkdir(parents=True, exist_ok=True)
(OWN / "measure").mkdir(exist_ok=True)
for f in ["cut.wgsl", "build.py", "frames.py", "melt.wgsl"]:
    shutil.copy(PIECE / f, OWN / f)
for f in ["track.py", "outline.py", "model.py"]:
    shutil.copy(HERE / f, OWN / "measure" / f)
json.dump(doc, open(OUT / f"{NAME}.json", "w"), indent=1)
print("wrote", OUT / f"{NAME}.json", "and", OWN, sims)
