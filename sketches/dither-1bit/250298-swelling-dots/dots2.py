"""The dot centres again, every dot at its smallest: in frame 2 (measure.py's) the dots near the centre had already
merged as the wave began there, so the middle got one dot instead of a cluster. Here each pixel is read from the frame
where the wave's phase at its distance is mid-way through the small plateau (phase 47: curve.json's speed and centre),
so all dots are ~1.3 px and apart; blobs -> centres (ink-weighted). Rewrites dots.json (the old one kept as
dots-frame2.json) and prints the gif's grey levels (its palette).

  python sketches/dither-1bit/250298-swelling-dots/dots2.py
"""
import json
import shutil
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
w = json.load(open(HERE / "wave.json"))
cv = json.load(open(HERE / "curve.json"))
T = 64
paper, ink_v = w["paper"], w["ink"]
A = np.stack([np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64) / 255 for k in range(T)])
cov = np.clip((paper - A) / (paper - ink_v), 0, 1)
H, W = A.shape[1:]
yy, xx = np.mgrid[0:H, 0:W]
cx, cy = cv["centre"]
d = np.hypot(xx - cx, yy - cy)
t = np.round(47 + d / cv["speed"]).astype(int) % T
comp = np.take_along_axis(cov, t[None], axis=0)[0]
lab, n = ndimage.label(comp > 0.35)
cen = np.array(ndimage.center_of_mass(comp, lab, range(1, n + 1)))
area = ndimage.sum(comp, lab, range(1, n + 1))
print("composite: %d dots, area median %.2f px, p10 %.2f, p90 %.2f, max %.2f" % (n, np.median(area), np.percentile(area, 10), np.percentile(area, 90), area.max()))
tree = cKDTree(cen)
dd, _ = tree.query(cen, k=2)
print("nearest neighbour: median %.2f, p10 %.2f, min %.2f" % (np.median(dd[:, 1]), np.percentile(dd[:, 1], 10), dd[:, 1].min()))
dc = np.hypot(cen[:, 1] - cx, cen[:, 0] - cy)
print("dots within 40 px of the wave's centre: %d (frame 2 had %d)" % (
    (dc < 40).sum(), (np.hypot(np.array(json.load(open(HERE / "dots.json"))["centres"])[:, 1] - cx, np.array(json.load(open(HERE / "dots.json"))["centres"])[:, 0] - cy) < 40).sum()))
big = area > 3 * np.median(area)
print("blobs over 3 x the median area (merged?): %d" % big.sum())
if not (HERE / "dots-frame2.json").exists():
    shutil.copy(HERE / "dots.json", HERE / "dots-frame2.json")
json.dump({"centres": cen.tolist(), "area": area.tolist(), "from": "composite at phase 47"}, open(HERE / "dots.json", "w"))
q = (A * 255 + 0.5).astype(np.uint8)
vals, counts = np.unique(q, return_counts=True)
o = np.argsort(-counts)
print("grey levels (all, by share):", " ".join("%d:%.4f" % (vals[i], counts[i] / counts.sum()) for i in o))
print("-> dots.json")
