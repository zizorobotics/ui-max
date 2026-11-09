"""Each frame's own angle of the turn: with the perspective fit (fit-persp.json), searches per frame the angle (in turns)
that best matches the gif's cells, and sets it beside two clocks: uniform (k / 54) and the gif's own frame times (the
durations, 80 or 90 ms, summed). Writes angles.json (per frame: the fitted angle and its agreement).

  python sketches/dither-1bit/14871647-bayer-torus/anglefit.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageSequence

HERE = Path(__file__).resolve().parent
src = (HERE / "fit.py").read_text(encoding="utf-8").split("import sys\nif len(sys.argv)")[0]
ns = {"__file__": str(HERE / "fit.py")}
exec(compile(src, "fit.py", "exec"), ns)
f = json.load(open(HERE / "fit-persp.json"))
T = ns["T"]
thr, ref = ns["thr"], ns["lit_ref"]
l = np.array(f["light"]) / np.linalg.norm(f["light"])
GIF = ns["HERE"].parents[2] / "collection" / "arena" / "1-bit-animations" / "14871647-mwrc-dither-gif" / "original.gif"
durs = [fr.info.get("duration") for fr in ImageSequence.Iterator(Image.open(GIF))]
clock = np.concatenate([[0], np.cumsum(durs)[:-1]]) / sum(durs)
print("durations:", durs)
offs = np.arange(-0.04, 0.0401, 0.001)
out = []
for k in range(T):
    best = (0, 0)
    # render this frame at a set of start offsets: frames=[k] with start shifted
    for o in offs:
        h, nn = ns["render"](f["major"], f["minor"], f["view"], f["tilt"], f["start"] + o, frames=[k], dist=f["dist"])
        tone = np.where(h[0], np.clip(f["gain"] * np.clip(nn[0] @ l, 0, 1) ** f["gamma"], 0, 1), 1.0)
        a = ((thr < tone) == ref[k]).mean()
        if a > best[0]:
            best = (a, o)
    ang = k / T + f["start"] + best[1]
    out.append({"frame": k, "angle": round(float(ang), 4), "agree": round(float(best[0]), 4)})
    print("  %2d  angle %.4f  (uniform %.4f, frame times %.4f)  agree %.4f" % (k, ang, k / T + f["start"], clock[k] + f["start"], best[0]), flush=True)
json.dump(out, open(HERE / "angles.json", "w"), indent=1)
a = np.array([o["angle"] for o in out])
print("mean agreement %.4f; rms angle error: uniform %.4f, frame times %.4f turns" % (
    np.mean([o["agree"] for o in out]), np.sqrt(np.mean((a - (np.arange(T) / T + f["start"])) ** 2)), np.sqrt(np.mean((a - (clock + f["start"])) ** 2))))
print("-> angles.json")
