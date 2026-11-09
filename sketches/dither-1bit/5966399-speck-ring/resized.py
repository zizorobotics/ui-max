"""Was the gif resized from another size? A nearest-neighbour enlargement repeats whole columns and rows: per column x,
the share of pixels equal to their right neighbour (inside the ring, over all frames), and per row the same downward;
then the Fourier fold of that share over candidate periods (a repeat every s / (s - 1) px), and the run lengths of
equal columns. Ours (renders/) has none.

  python sketches/dither-1bit/5966399-speck-ring/resized.py [ours]
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
p = json.load(open(HERE / "polar.json"))
cx, cy = p["centre"]
T = 17
names = [HERE / "renders" / ("frame_%03d.png" % k) for k in range(T)] if "ours" in sys.argv else [HERE / "ref" / ("f%02d.png" % k) for k in range(T)]
ink = np.stack([np.asarray(Image.open(n).convert("L"), dtype=np.float64) < 128 for n in names])
H, W = ink.shape[1:]
yy, xx = np.mgrid[0:H, 0:W]
r = np.hypot(xx - cx, yy - cy)
band = (r > 130) & (r < 230)
same_x = np.array([((ink[:, :, x] == ink[:, :, x + 1]) & band[None, :, x]).sum() / max(1, band[:, x].sum() * T) for x in range(W - 1)])
same_y = np.array([((ink[:, y, :] == ink[:, y + 1, :]) & band[None, y, :]).sum() / max(1, band[y, :].sum() * T) for y in range(H - 1)])
for name, s in (("columns", same_x), ("rows", same_y)):
    v = s[np.isfinite(s) & (s > 0)]
    print("%s: share equal to the next: median %.3f, p90 %.3f, max %.3f; above 0.99: %d" % (name, np.median(v), np.percentile(v, 90), v.max(), int((v > 0.99).sum())))
    idx = np.nonzero(s > 0.99)[0]
    if len(idx):
        print("   at", idx[:40].tolist(), "... gaps", np.diff(idx)[:30].tolist())
