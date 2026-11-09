"""The letters' faces thresholded from the reference (the salmon entries, #af5141 and lighter), cropped square round the
emblem into faces.png, and the extrusion measured: the face mask swept along (dx, dy) that best covers the whole emblem
(faces and red walls) is the walls' apparent direction and length.
    python sketches/chrome-logo/32412053-salmon-seal/measure/faces.py
"""
import numpy as np
from PIL import Image

D = 'sketches/chrome-logo/32412053-salmon-seal/'
img = np.asarray(Image.open('collection/arena/demoscene-logos/32412053-95-12-png/original.png').convert('RGB')).astype(int)
H, W = img.shape[:2]
bg = np.array([0x0e, 0x1d, 0x1a])
FACE = ['#af5141', '#b55d4b', '#b56953', '#b9745c', '#bb7f65', '#c08c6e', '#c29476', '#c6a080']
face = np.zeros((H, W), bool)
for hx in FACE:
    c = np.array([int(hx[1:3], 16), int(hx[3:5], 16), int(hx[5:7], 16)])
    face |= (img == c).all(-1)
emblem = ~(img == bg).all(-1)
ys, xs = np.nonzero(emblem)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
print('emblem bbox', x0, y0, x1, y1, 'faces px', int(face.sum()), 'emblem px', int(emblem.sum()))

# the sweep: faces moved by (dx, dy) * t for t in 0..1, united; scored against the emblem
best = None
fy, fx = np.nonzero(face)
for dx in range(-40, 41, 2):
    for dy in range(-40, 41, 2):
        sw = np.zeros((H, W), bool)
        n = max(abs(dx), abs(dy), 1)
        for k in range(n + 1):
            t = k / n
            X = np.clip(np.round(fx + dx * t).astype(int), 0, W - 1)
            Y = np.clip(np.round(fy + dy * t).astype(int), 0, H - 1)
            sw[Y, X] = True
        inter = (sw & emblem).sum(); union = (sw | emblem).sum()
        iou = inter / union
        if best is None or iou > best[0]:
            best = (iou, dx, dy)
print('sweep best iou %.3f at dx %d dy %d (px)' % best)

# a square crop round the emblem's centre, with margin, as the text3d mask
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
side = int(max(x1 - x0, y1 - y0) + 24) // 2 * 2
X0, Y0 = int(round(cx - side / 2)), int(round(cy - side / 2))
crop = face[Y0:Y0 + side, X0:X0 + side]
Image.fromarray((crop * 255).astype(np.uint8)).save(D + 'faces.png')
wpp = 2.0 / H
print('faces.png', side, 'px at', X0, Y0, '-> size', round(side * wpp, 5), 'position', [round((X0 + side / 2 - W / 2) * wpp, 5), round(-(Y0 + side / 2 - H / 2) * wpp, 5), 0])
