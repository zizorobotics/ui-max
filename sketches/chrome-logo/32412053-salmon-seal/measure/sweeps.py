"""The walls' sweep per letter: the faces of one band of columns moved by (dx, dy) * t, t in 0..1, scored (IoU) against
the emblem in the same band widened by 40 px. A sweep that grows from left to right letters is perspective (a vanishing
point); one shared sweep is a parallel (long-lens) extrusion.
    python sketches/chrome-logo/32412053-salmon-seal/measure/sweeps.py
"""
import numpy as np
from PIL import Image

img = np.asarray(Image.open('collection/arena/demoscene-logos/32412053-95-12-png/original.png').convert('RGB')).astype(int)
H, W = img.shape[:2]
bg = np.array([0x0e, 0x1d, 0x1a])
FACE = ['#af5141', '#b55d4b', '#b56953', '#b9745c', '#bb7f65', '#c08c6e', '#c29476', '#c6a080']
face = np.zeros((H, W), bool)
for hx in FACE:
    c = np.array([int(hx[1:3], 16), int(hx[3:5], 16), int(hx[5:7], 16)])
    face |= (img == c).all(-1)
emblem = ~(img == bg).all(-1)
# the letters' column bands, read off the face mask's column profile
cols = face.sum(0)
xs = np.nonzero(cols)[0]
print('face columns', xs.min(), xs.max())
bands = [(198, 262), (262, 318), (318, 372), (372, 420)]
for b0, b1 in bands:
    f = face.copy(); f[:, :b0] = False; f[:, b1:] = False
    fy, fx = np.nonzero(f)
    lo, hi = max(0, b0 - 40), min(W, b1 + 40)
    best = None
    for dx in range(-40, 41, 2):
        for dy in range(-30, 31, 2):
            sw = np.zeros((H, W), bool)
            n = max(abs(dx), abs(dy), 1)
            for k in range(n + 1):
                t = k / n
                sw[np.clip(np.round(fy + dy * t).astype(int), 0, H - 1), np.clip(np.round(fx + dx * t).astype(int), 0, W - 1)] = True
            e = emblem[:, lo:hi]; s = sw[:, lo:hi]
            # only the emblem not covered by other letters' faces counts against
            inter = (s & e).sum(); union = (s | (e & ~(face[:, lo:hi] & ~f[:, lo:hi]))).sum()
            iou = inter / max(union, 1)
            if best is None or iou > best[0]:
                best = (iou, dx, dy)
    print(f'band {b0}-{b1}: best iou {best[0]:.3f} dx {best[1]} dy {best[2]}')
