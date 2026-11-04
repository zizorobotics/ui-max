"""Reference frame vs our render: a difference picture (red = we have ink the reference lacks, blue = the reverse) and
per-block mean |difference|. usage: diff.py <ref frame f00..f14> <our frame number>"""
import os
import sys
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
rf, of = sys.argv[1], int(sys.argv[2])
ref = np.asarray(Image.open(os.path.join(here, 'ref', rf + '.png')).convert('L'), np.float32) / 255
ours = np.asarray(Image.open(os.path.join(here, '..', 'renders', f'frame_{of:03d}.png')).convert('L'), np.float32) / 255
d = ours - ref
img = np.full(ref.shape + (3,), 255, np.uint8)
g = (ref * 255 * 0.35 + 255 * 0.65).astype(np.uint8)
img[..., 0] = img[..., 1] = img[..., 2] = g
dark_more = np.clip(-d, 0, 1)    # ours darker: ink we have that they do not
light_more = np.clip(d, 0, 1)
img[..., 1] = (img[..., 1] * (1 - dark_more) * (1 - light_more)).astype(np.uint8)
img[..., 2] = (img[..., 2] * (1 - dark_more)).astype(np.uint8)
img[..., 0] = (img[..., 0] * (1 - light_more)).astype(np.uint8)
out = Image.fromarray(img)
out.save(os.path.join(here, f'diff_{rf}_{of}.png'))
blocks = {'A_alle': (30, 28, 415, 286), 'B_two': (410, 58, 546, 284), 'C_kunst': (52, 280, 316, 690),
          'D_hex': (310, 260, 580, 530), 'E_art': (52, 680, 316, 762), 'F_grid': (312, 505, 568, 762)}
print('all', round(float(np.abs(d).mean()), 4), 'px >0.25:', int((np.abs(d) > 0.25).sum()))
for k, (x0, y0, x1, y1) in blocks.items():
    s = d[y0:y1, x0:x1]
    print(k, 'mean|d|', round(float(np.abs(s).mean()), 4), 'px>0.25', int((np.abs(s) > 0.25).sum()),
          'ours darker', int((s < -0.25).sum()), 'ours lighter', int((s > 0.25).sum()))
for k in sys.argv[3:]:
    x0, y0, x1, y1 = blocks[k]
    c = out.crop((x0, y0, x1, y1))
    z = 3 if max(c.size) < 300 else 2
    c.resize((c.size[0] * z, c.size[1] * z), Image.NEAREST).save(os.path.join(here, f'diff_{rf}_{of}_{k}.png'))
