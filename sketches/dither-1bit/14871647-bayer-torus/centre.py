"""Is the torus centred where the fit assumes? With the perspective fit (fit-persp.json), scores the gif's cells with the
torus moved by a fraction of a cell in x and y (the view's centre), every third frame, then all frames for the best.

  python sketches/dither-1bit/14871647-bayer-torus/centre.py
"""
import json
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
src = (HERE / "fit.py").read_text(encoding="utf-8").split("import sys\nif len(sys.argv)")[0]
ns = {"__file__": str(HERE / "fit.py")}
exec(compile(src, "fit.py", "exec"), ns)
f = json.load(open(HERE / "fit-persp.json"))
thr, ref = ns["thr"][None], ns["lit_ref"]
l = np.array(f["light"]) / np.linalg.norm(f["light"])
PX, OX, PY, OY, T = ns["PX"], ns["OX"], ns["PY"], ns["OY"], ns["T"]


def agree(dx, dy, frames, sel):
    ns["ux"] = (OX + (np.arange(77) + 0.5 - dx) * PX) / 600.0
    ns["uy"] = (OY + (np.arange(77) + 0.5 - dy) * PY) / 600.0
    h, nn = ns["render"](f["major"], f["minor"], f["view"], f["tilt"], f["start"], frames=frames, dist=f["dist"])
    tone = np.where(h, np.clip(f["gain"] * np.clip(nn @ l, 0, 1) ** f["gamma"], 0, 1), 1.0)
    return ((thr < tone) == ref[sel]).mean()


best = (0, 0, 0)
for dy in (-0.5, -0.25, 0.0, 0.25, 0.5):
    row = []
    for dx in (-0.5, -0.25, 0.0, 0.25, 0.5):
        a = agree(dx, dy, range(0, T, 3), slice(0, T, 3))
        row.append(a)
        if a > best[0]:
            best = (a, dx, dy)
    print("  dy %+.2f: %s" % (dy, " ".join("%.4f" % v for v in row)), flush=True)
print("best (cells): dx %+.2f dy %+.2f -> %.4f; all frames %.4f (centred %.4f)" % (
    best[1], best[2], best[0], agree(best[1], best[2], range(T), slice(None)), agree(0, 0, range(T), slice(None))))
