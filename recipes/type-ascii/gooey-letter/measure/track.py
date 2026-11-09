"""Track the R over arena-1515156's 120 frames and recover its true outline.

Per frame: ink = luma < 0.5; the R is the biggest connected blob (the dots fused to it come along); an opening with a
disc (radius 11) strips the dots and necks; its centroid and box give the drift. Then every frame's R blob is moved
back by its drift (integer + bilinear) and ANDed: a fused dot sits at a different place on the letter in each frame,
so what stays black in every frame is the letter itself.

    python sketches/type-ascii/1515156-beaded-r/measure/track.py [--table] [--mask out.png]
"""
import sys
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
GIF = HERE.parent / "gif"


def disk(r):
    y, x = np.mgrid[-r:r + 1, -r:r + 1]
    return (x * x + y * y) <= r * r


def load(i):
    a = np.asarray(Image.open(GIF / f"{i:03d}.png").convert("RGB"), dtype=np.float64) / 255.0
    return a @ np.array([0.2126, 0.7152, 0.0722])


def r_blob(luma):
    ink = luma < 0.5
    lab, n = ndi.label(ink)
    sizes = ndi.sum(ink, lab, index=np.arange(1, n + 1))
    k = int(np.argmax(sizes)) + 1
    return lab == k


def main():
    argv = sys.argv[1:]
    se = disk(11)
    rows = []
    blobs = []
    for i in range(120):
        L = load(i)
        b = r_blob(L)
        core = ndi.binary_opening(b, structure=se)
        ys, xs = np.nonzero(core)
        cx, cy = xs.mean(), ys.mean()
        rows.append({"i": i, "cx": round(float(cx), 2), "cy": round(float(cy), 2),
                     "x0": int(xs.min()), "x1": int(xs.max()), "y0": int(ys.min()), "y1": int(ys.max()),
                     "area": int(core.sum())})
        blobs.append((b, L))
    if "--table" in argv:
        for r in rows:
            print(r["i"], r["cx"], r["cy"], r["x0"], r["x1"], r["y0"], r["y1"], r["area"], r["x1"] - r["x0"], r["y1"] - r["y0"])
    json.dump(rows, open(HERE / "track.json", "w"), indent=0)
    print("wrote", HERE / "track.json")


if __name__ == "__main__":
    main()
