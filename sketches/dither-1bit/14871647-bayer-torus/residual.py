"""Where the fitted torus (fit.json) disagrees with the gif's cells: per frame the agreement and the two kinds of miss
(we print paper where the gif has ink; we print ink where the gif has paper), and the mean miss map over the loop as
text (rows of 77 cells, '+' ours too dark, '-' ours too light, '.' agree).

  python sketches/dither-1bit/14871647-bayer-torus/residual.py [frame]
"""
import json
import sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
sys.argv = sys.argv[:1] + ["--lib"] + sys.argv[1:]
import importlib.util
spec = importlib.util.spec_from_file_location("fit", HERE / "fit.py")
src = (HERE / "fit.py").read_text(encoding="utf-8").split("import sys\nif len(sys.argv)")[0]
ns = {"__file__": str(HERE / "fit.py")}
exec(compile(src, "fit.py", "exec"), ns)
f = json.load(open(HERE / "fit.json"))
hit, n = ns["render"](f["major"], f["minor"], f["view"], f["tilt"], f["start"])
l = np.array(f["light"]) / np.linalg.norm(f["light"])
tone = np.where(hit, np.clip(f["gain"] * np.clip(n @ l, 0, 1) ** f["gamma"], 0, 1), 1.0)
pred = ns["thr"][None] < tone
ref = ns["lit_ref"]
agree = (pred == ref).mean(axis=(1, 2))
dark = (~pred & ref).mean(axis=(1, 2))
light = (pred & ~ref).mean(axis=(1, 2))
print("frame agreement (ours too dark / too light):")
for k in range(0, 54):
    print("  %2d %.3f (%.3f / %.3f)" % (k, agree[k], dark[k], light[k]), end="\n" if k % 3 == 2 else "")
# silhouettes: hit against the gif's ink extent per frame (columns and rows with any ink)
inkc = (~ref).any(axis=1).sum(axis=1)
hitc = hit.any(axis=1).sum(axis=1)
inkr = (~ref).any(axis=2).sum(axis=1)
hitr = hit.any(axis=2).sum(axis=1)
print("ink width vs hit width in cells, frames 0..53 step 3:")
print("  gif ", " ".join("%2d" % v for v in inkc[::3]))
print("  ours", " ".join("%2d" % v for v in hitc[::3]))
print("ink height vs hit height:")
print("  gif ", " ".join("%2d" % v for v in inkr[::3]))
print("  ours", " ".join("%2d" % v for v in hitr[::3]))
k = int(sys.argv[2]) if len(sys.argv) > 2 else int(np.argmin(agree))
print("frame", k, "miss map ('+' ours ink, gif paper; '-' ours paper, gif ink; '#' both ink; '.' both paper):")
for r in range(77):
    row = ""
    for c in range(77):
        a, b = pred[k, r, c], ref[k, r, c]
        row += "." if a and b else "#" if not a and not b else "-" if a and not b else "+"
    print("   " + row)
