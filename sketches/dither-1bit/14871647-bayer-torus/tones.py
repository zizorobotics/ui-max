"""Which shading curve the gif's render used: with the perspective fit's geometry and light (fit-persp.json), scores
tone curves of n.l against the gif's cells: a power law (fit.py's), the sRGB encoding of a linear Lambert (with a gain),
a power law plus an ambient, and half-Lambert. Each curve's few numbers by a small grid.

  python sketches/dither-1bit/14871647-bayer-torus/tones.py
"""
import json
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
src = (HERE / "fit.py").read_text(encoding="utf-8").split("import sys\nif len(sys.argv)")[0]
ns = {"__file__": str(HERE / "fit.py")}
exec(compile(src, "fit.py", "exec"), ns)
f = json.load(open(HERE / "fit-persp.json"))
hit, n = ns["render"](f["major"], f["minor"], f["view"], f["tilt"], f["start"], dist=f["dist"])
l = np.array(f["light"]) / np.linalg.norm(f["light"])
d = np.clip(n @ l, -1, 1)
thr, ref = ns["thr"][None], ns["lit_ref"]


def agree(tone):
    return ((thr < np.where(hit, np.clip(tone, 0, 1), 1.0)) == ref).mean()


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


dp = np.clip(d, 0, 1)
best = {}
for g in np.arange(0.50, 0.71, 0.01):
    for gm in np.arange(0.40, 0.66, 0.025):
        a = agree(g * dp ** gm)
        if a > best.get("power", (0,))[0]:
            best["power"] = (a, round(g, 3), round(gm, 3))
for k in np.arange(0.15, 0.60, 0.01):
    a = agree(srgb(k * dp))
    if a > best.get("srgb", (0,))[0]:
        best["srgb"] = (a, round(k, 3))
for k in np.arange(0.15, 0.60, 0.02):
    for amb in (0.0, 0.002, 0.005, 0.01, 0.02):
        a = agree(srgb(k * dp + amb))
        if a > best.get("srgb+ambient", (0,))[0]:
            best["srgb+ambient"] = (a, round(k, 3), amb)
for g in np.arange(0.5, 0.75, 0.02):
    for gm in np.arange(0.5, 2.6, 0.1):
        a = agree(g * ((d * 0.5 + 0.5) ** gm))
        if a > best.get("half-lambert", (0,))[0]:
            best["half-lambert"] = (a, round(g, 3), round(gm, 3))
for name, v in best.items():
    print("%-14s %s" % (name, v))
