"""Side by side at the SAME frames: reference gif frame k over our render k, and their difference (red: ours darker,
cyan: the reference darker). Writes measure/side.png. Usage: side.py 0,10,25,50,75,100,125,145 [crop x0 y0 x1 y1]

python sketches/dither-1bit/1160619-half-rings/measure/side.py 0,25,50,75
"""
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REN = os.path.join(HERE, '..', 'renders')


def main():
    ks = [int(s) for s in (sys.argv[1] if len(sys.argv) > 1 else '0,25,50,75,100,125').split(',')]
    crop = [int(v) for v in sys.argv[2:6]] if len(sys.argv) >= 6 else None
    tiles = []
    for k in ks:
        r = np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k)).convert('L'), dtype=np.float32)
        o = np.asarray(Image.open(os.path.join(REN, 'frame_%03d.png' % k)).convert('L'), dtype=np.float32)
        if crop:
            x0, y0, x1, y1 = crop
            r, o = r[y0:y1, x0:x1], o[y0:y1, x0:x1]
        d = np.zeros(r.shape + (3,), np.float32) + 255
        diff = o - r
        d[..., 0] -= np.clip(-diff, 0, 255)      # the reference lighter than ours (ours darker): red stays, others drop
        d[..., 1] -= np.clip(-diff, 0, 255) + np.clip(diff, 0, 255)
        d[..., 2] -= np.clip(-diff, 0, 255)
        d[..., 0] -= np.clip(diff, 0, 255)       # ours lighter (the reference darker): cyan
        col = np.concatenate([np.stack([r] * 3, -1), np.stack([o] * 3, -1), np.clip(d, 0, 255)], axis=0)
        tiles.append(col)
        print('frame %3d: mean |diff| %.4f  pixels off by > 64: %d' % (k, np.abs(diff).mean() / 255, int((np.abs(diff) > 64).sum())))
    img = np.concatenate(tiles, axis=1).astype(np.uint8)
    im = Image.fromarray(img)
    if crop:
        im = im.resize((im.width * 3, im.height * 3), Image.NEAREST)
    im.save(os.path.join(HERE, 'side.png'))
    print('wrote measure/side.png', im.size)


if __name__ == '__main__':
    main()
