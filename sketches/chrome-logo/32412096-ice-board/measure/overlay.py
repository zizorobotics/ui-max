"""layout.json's letters and cubes as wire boxes over the reference (and the board's tile seams), through place.py's
camera, to place them before any capture.
    python sketches/chrome-logo/32412096-ice-board/measure/overlay.py [img] [k]
"""
import json
import sys
import numpy as np
from PIL import Image, ImageDraw

fr = json.load(open('sketches/chrome-logo/32412096-ice-board/measure/frame.json'))
lay = json.load(open('sketches/chrome-logo/32412096-ice-board/measure/layout.json'))
W, H = 704, 556
cam = json.load(open('sketches/chrome-logo/32412096-ice-board/measure/camera.json'))
f = cam['f']
O, ex, ey, ez = (np.array(fr[k]) for k in ('O', 'ex', 'ey', 'ez'))
src = sys.argv[1] if len(sys.argv) > 1 else 'collection/arena/demoscene-logos/32412096-kane-png/original.png'
k = int(sys.argv[2]) if len(sys.argv) > 2 else 2


def image(b):
    P = O + b[0] * ex + b[1] * ey + b[2] * ez
    return (W / 2 + f * P[0] / -P[2]) * k, (H / 2 - f * P[1] / -P[2]) * k


im = Image.open(src).convert('RGB').resize((W * k, H * k), Image.NEAREST)
d = ImageDraw.Draw(im)
TZ = fr['tile'][1]
for i in range(6):
    d.line([image((i, 0, 0)), image((i, 0, 5 * TZ))], fill=(255, 0, 255))
    d.line([image((0, 0, i * TZ)), image((5, 0, i * TZ))], fill=(255, 0, 255))


def box(corners, col):
    # corners: 8 board points, a bottom ring 0-3 and a top ring 4-7
    P = [image(c) for c in corners]
    for a, b in ((0, 1), (1, 2), (2, 3), (3, 0), (4, 5), (5, 6), (6, 7), (7, 4), (0, 4), (1, 5), (2, 6), (3, 7)):
        d.line([P[a], P[b]], fill=col, width=1)


for name, o in lay.items():
    if name == 'note':
        continue
    x, z = o['at']
    if o['kind'] == 'cube':
        a = np.radians(o['yaw']); s = o['size'] / 2
        c, sn = np.cos(a), np.sin(a)
        ring = [(x + c * dx - sn * dz, z + sn * dx + c * dz) for dx, dz in ((-s, -s), (s, -s), (s, s), (-s, s))]
        box([(p[0], 0, p[1]) for p in ring] + [(p[0], 2 * s, p[1]) for p in ring], (255, 255, 0))
        continue
    phi = np.radians(o['dir']); w, h, dep = o['w'], o['h'], o['depth']
    if o['kind'] == 'flat':
        t = np.array([np.cos(phi), 0, np.sin(phi)]); s = np.array([-np.sin(phi), 0, np.cos(phi)])
        c0 = np.array([x, 0, z])
        ring = [c0 + s * a + t * b for a, b in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]
        box(ring + [r + np.array([0, dep, 0]) for r in ring], (0, 255, 0))
        d.line([image(c0 + np.array([0, dep, 0])), image(c0 + t * h / 2 + np.array([0, dep, 0]))], fill=(255, 0, 0), width=2)
    else:
        s = np.array([np.cos(phi), 0, np.sin(phi)]); nrm = np.array([-np.sin(phi), 0, np.cos(phi)])
        c0 = np.array([x, 0, z])
        ring = [c0 + s * a + nrm * b for a, b in ((-w / 2, dep / 2), (w / 2, dep / 2), (w / 2, -dep / 2), (-w / 2, -dep / 2))]
        box(ring + [r + np.array([0, h, 0]) for r in ring], (0, 255, 255))
        d.line([image(c0 + nrm * dep / 2), image(c0 + nrm * dep / 2 + s * w / 2)], fill=(255, 0, 0), width=2)
im.save('sketches/chrome-logo/32412096-ice-board/measure/overlay.png')
print('overlay.png', im.size)
