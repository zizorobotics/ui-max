"""The tag's faces thresholded from the reference (its aqua ramp from #77aaaa up), the whole tag (every aqua entry), the
walls' sweep (the face mask moved by (dx, dy) * t, t in 0..1, that best covers the tag), and a square crop as the mask.
    python sketches/chrome-logo/32412129-crumble-tag/measure/faces.py [first face entry]
"""
import sys
import numpy as np
from PIL import Image

D = 'sketches/chrome-logo/32412129-crumble-tag/'
img = np.asarray(Image.open('collection/arena/demoscene-logos/32412129-nose-png/original.png').convert('RGB')).astype(int)
H, W = img.shape[:2]
RAMP = ['#0c334b', '#13334e', '#1a4452', '#225554', '#336666', '#447777', '#558888', '#6f9e9d', '#77aaaa', '#88bbbb',
        '#99cccc', '#aadddd', '#bbeeee', '#ccffff', '#ddffff', '#eeffff', '#ffffff']
first = sys.argv[1] if len(sys.argv) > 1 else '#77aaaa'
k0 = RAMP.index(first)


def mask_of(entries):
    m = np.zeros((H, W), bool)
    for hx in entries:
        c = np.array([int(hx[1:3], 16), int(hx[3:5], 16), int(hx[5:7], 16)])
        m |= (img == c).all(-1)
    return m


face = mask_of(RAMP[k0:])
tag = mask_of(RAMP)
# keep the signature out: it sits on the strip at x 505-565, y 330-370 in darker blues not in the ramp
ys, xs = np.nonzero(tag)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
print('tag bbox', x0, y0, x1, y1, 'faces', int(face.sum()), 'tag', int(tag.sum()))
fy, fx = np.nonzero(face)
best = None
for dx in range(-16, 17, 2):
    for dy in range(-16, 17, 2):
        sw = np.zeros((H, W), bool)
        n = max(abs(dx), abs(dy), 1)
        for k in range(n + 1):
            t = k / n
            sw[np.clip(np.round(fy + dy * t).astype(int), 0, H - 1), np.clip(np.round(fx + dx * t).astype(int), 0, W - 1)] = True
        iou = (sw & tag).sum() / (sw | tag).sum()
        if best is None or iou > best[0]:
            best = (iou, dx, dy)
print('sweep best iou %.3f at dx %d dy %d (px)' % best)
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
side = int(max(x1 - x0, y1 - y0) + 24) // 2 * 2
X0, Y0 = int(round(cx - side / 2)), int(round(cy - side / 2))
pad = np.zeros((H + 2 * side, W + 2 * side), bool)
pad[side:side + H, side:side + W] = face
crop = pad[side + Y0:side + Y0 + side, side + X0:side + X0 + side]
Image.fromarray((crop * 255).astype(np.uint8)).save(D + 'faces.png')
pad[side:side + H, side:side + W] = tag
Image.fromarray((pad[side + Y0:side + Y0 + side, side + X0:side + X0 + side] * 255).astype(np.uint8)).save(D + 'measure/tag.png')
wpp = 2.0 / H
print('faces.png', side, 'px at', X0, Y0, '-> size', round(side * wpp, 5), 'position', [round((X0 + side / 2 - W / 2) * wpp, 5), round(-(Y0 + side / 2 - H / 2) * wpp, 5), 0])
