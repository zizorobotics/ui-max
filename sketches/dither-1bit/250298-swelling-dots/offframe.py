"""The dots just outside the gif's frame, read from what they ink when they swell. Each border pixel (within 13 px of an
edge) is read at the frames when the wave's phase there sits on the large plateau (radius ~11); the gif's ink there
that the in-frame dots (dots.json) leave uncovered is the off-frame dots' share. Greedy: on a padded grid outside the
frame, the disc of the plateau radius covering the most uncovered ink and the least paper is placed, until none adds
more than 6 px. Writes offframe.json (positions as row, column in pixel indices).

  python sketches/dither-1bit/250298-swelling-dots/offframe.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
w = json.load(open(HERE / "wave.json"))
cv = json.load(open(HERE / "curve.json"))
cen = np.array(json.load(open(HERE / "dots.json"))["centres"])
T, S, PAD = 64, 500, 14
paper, ink_v = w["paper"], w["ink"]
A = np.stack([np.asarray(Image.open(HERE / "ref" / ("f%02d.png" % k)).convert("L"), dtype=np.float64) / 255 for k in range(T)])
cov = np.clip((paper - A) / (paper - ink_v), 0, 1)
curve = np.array(cv["curve"])
R = float(np.median(curve[np.argsort(curve)[-120:]]))  # the plateau radius
yy, xx = np.mgrid[0:S, 0:S]
d = np.hypot(xx - cv["centre"][0], yy - cv["centre"][1])
edge = np.minimum(np.minimum(xx, S - 1 - xx), np.minimum(yy, S - 1 - yy))
band = edge < 13
# the gif's ink on the plateau: for each pixel, the mean over the frames where its phase is 8, 12, 16, 20
g = np.zeros((S, S))
for ph in (8, 12, 16, 20):
    t = np.round(ph + d / cv["speed"]).astype(int) % T
    g += np.take_along_axis(cov, t[None], axis=0)[0]
g /= 4
# what the in-frame dots ink at radius R
tree = cKDTree(cen[:, ::-1] + 0.5)
nd, _ = tree.query(np.stack([xx.ravel() + 0.5, yy.ravel() + 0.5], 1))
ours = (nd.reshape(S, S) < R)
resid = band & (g > 0.5) & ~ours
over = band & (g < 0.5)
print("plateau radius %.2f; border pixels %d, gif ink uncovered %d, gif paper %d" % (R, band.sum(), resid.sum(), over.sum()))
# padded grids: candidate centres anywhere in the pad outside the frame
r_ = int(np.ceil(R))
ky, kx = np.mgrid[-r_:r_ + 1, -r_:r_ + 1]
disc = (np.hypot(ky, kx) < R).astype(np.float64)
P_res = np.pad(resid.astype(np.float64), PAD)
P_over = np.pad(over.astype(np.float64), PAD)
outside = np.ones((S + 2 * PAD, S + 2 * PAD), bool)
outside[PAD:PAD + S, PAD:PAD + S] = False
placed = []
while True:
    gain = fftconvolve(P_res, disc, mode="same") - 2.0 * fftconvolve(P_over, disc, mode="same")
    gain[~outside] = -1e9
    j = np.unravel_index(int(np.argmax(gain)), gain.shape)
    if gain[j] < 6:
        break
    y0, x0 = j[0] - PAD, j[1] - PAD
    placed.append((float(y0), float(x0)))
    m = np.hypot(np.arange(S + 2 * PAD)[:, None] - j[0], np.arange(S + 2 * PAD)[None, :] - j[1]) < R
    P_res[m] = 0
print("off-frame dots placed: %d; uncovered gif ink left %d px" % (len(placed), int(P_res.sum())))
json.dump({"centres": placed, "radius": R}, open(HERE / "offframe.json", "w"), indent=1)
print("-> offframe.json")
