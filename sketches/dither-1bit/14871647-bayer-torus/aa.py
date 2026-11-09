"""Was the gif's 77-cell render anti-aliased? With the perspective fit (fit-persp.json): the share of misses on the
silhouette (cells whose 3 x 3 neighbourhood holds both torus and background) against inside, then the agreement when
each cell's tone is the mean of n x n samples (background counted as paper, tone 1) instead of one at its centre.

  python sketches/dither-1bit/14871647-bayer-torus/aa.py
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
PX, OX, PY, OY = ns["PX"], ns["OX"], ns["PY"], ns["OY"]


def tone_at(ux, uy):
    ns["ux"], ns["uy"] = ux, uy
    h, nn = ns["render"](f["major"], f["minor"], f["view"], f["tilt"], f["start"], dist=f["dist"])
    return h, np.where(h, np.clip(f["gain"] * np.clip(nn @ l, 0, 1) ** f["gamma"], 0, 1), 1.0)


base_ux = (OX + (np.arange(77) + 0.5) * PX) / 600.0
base_uy = (OY + (np.arange(77) + 0.5) * PY) / 600.0
h, t1 = tone_at(base_ux, base_uy)
pred = thr < t1
miss = pred != ref
from numpy.lib.stride_tricks import sliding_window_view as swv
hp = np.pad(h, ((0, 0), (1, 1), (1, 1)), mode="edge")
win = swv(hp, (3, 3), axis=(1, 2))
edge = win.any(axis=(-1, -2)) & ~win.all(axis=(-1, -2))
print("one sample: agreement %.4f; misses on the silhouette %.4f of edge cells, inside %.4f of torus cells" % (
    1 - miss.mean(), miss[edge].mean(), miss[h & ~edge].mean()))
print("misses: %d on edges, %d inside, %d outside" % (miss[edge].sum(), miss[h & ~edge].sum(), miss[~h & ~edge].sum()))
for nss in (2, 3, 4):
    acc = np.zeros_like(t1)
    for sy in range(nss):
        for sx in range(nss):
            ux = (OX + (np.arange(77) + (sx + 0.5) / nss) * PX) / 600.0
            uy = (OY + (np.arange(77) + (sy + 0.5) / nss) * PY) / 600.0
            acc += tone_at(ux, uy)[1]
    tn = acc / (nss * nss)
    print("%d x %d samples: agreement %.4f" % (nss, nss, ((thr < tn) == ref).mean()), flush=True)
