"""Extract every frame of the reference gif with its duration; print what changes between frames."""
import os
import sys
from PIL import Image, ImageSequence
import numpy as np

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..', '..', '..'))
src = os.path.join(root, 'collection', 'arena', 'graphic-scores-2', '174106-mhg-af-ani-02-gif', 'original.gif')
out = os.path.join(here, 'ref')
os.makedirs(out, exist_ok=True)

im = Image.open(src)
print('size', im.size, 'loop', im.info.get('loop'), 'mode', im.mode)
prev = None
for k, fr in enumerate(ImageSequence.Iterator(im)):
    d = fr.info.get('duration')
    rgb = fr.convert('RGB')
    a = np.asarray(rgb).astype(np.float32) / 255
    rgb.save(os.path.join(out, f'f{k:02d}.png'))
    g = a.mean(axis=2)
    dark = (g < 0.5).mean()
    msg = f'frame {k:2d} dur {d} ms  dark share {dark:.4f}'
    if prev is not None:
        diff = np.abs(g - prev) > 0.25
        if diff.any():
            ys, xs = np.nonzero(diff)
            msg += f'  changed px {diff.sum():6d} bbox x {xs.min()}-{xs.max()} y {ys.min()}-{ys.max()}'
        else:
            msg += '  identical'
    print(msg)
    prev = g
