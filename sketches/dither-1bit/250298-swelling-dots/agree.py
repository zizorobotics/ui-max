"""Our capture against the gif, pixel by pixel: per frame the ink share of both, the mean coverage difference, the share
of pixels at exactly the same grey; and by distance from the wave's centre (40 px rings) the mean signed coverage
difference over the loop (+: ours darker).

  python sketches/dither-1bit/250298-swelling-dots/agree.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
w = json.load(open(HERE / "wave.json"))
cv = json.load(open(HERE / "curve.json"))
paper, ink_v = w["paper"], w["ink"]
T = 64
ref = np.stack([np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64) for k in range(T)])
ours = np.stack([np.asarray(Image.open(HERE / "renders" / ("frame_%03d.png" % k)).convert("L"), dtype=np.float64) for k in range(T)])
cr = np.clip((paper * 255 - ref) / ((paper - ink_v) * 255), 0, 1)
co = np.clip((paper * 255 - ours) / ((paper - ink_v) * 255), 0, 1)
same = (np.abs(ref - ours) < 1.5).mean(axis=(1, 2))
print("frame: ink gif / ours, mean |diff|, same grey")
for k in range(0, T, 4):
    print("  %2d  %.3f / %.3f  %.3f  %.3f" % (k, cr[k].mean(), co[k].mean(), np.abs(cr[k] - co[k]).mean(), same[k]))
print("all frames: mean |diff| %.4f, same grey %.4f" % (np.abs(cr - co).mean(), same.mean()))
H, W = ref.shape[1:]
yy, xx = np.mgrid[0:H, 0:W]
d = np.hypot(xx - cv["centre"][0], yy - cv["centre"][1])
for r0 in range(0, 360, 40):
    m = (d >= r0) & (d < r0 + 40)
    if m.any():
        print("  ring %3d-%3d: signed %+.4f  |diff| %.4f" % (r0, r0 + 40, (co - cr)[:, m].mean(), np.abs(co - cr)[:, m].mean()))
edge = np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy))
for e0, e1 in ((0, 4), (4, 8), (8, 12), (12, 20), (20, 400)):
    m = (edge >= e0) & (edge < e1)
    print("  %3d-%3d px from an edge: signed %+.4f  |diff| %.4f" % (e0, e1, (co - cr)[:, m].mean(), np.abs(co - cr)[:, m].mean()))
fl = (co.mean(axis=(1, 2)) > 0.9)
print("flooded frames (ours > 0.9 ink):", np.nonzero(fl)[0].tolist())
grey = np.unique(ours.astype(np.uint8))
print("our grey levels:", grey.tolist()[:20], "(%d)" % len(grey))
