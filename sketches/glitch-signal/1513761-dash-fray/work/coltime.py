# Column-over-time images: for each listed x, an image whose columns are frames (each `wide` px) and whose rows are the
# reference's rows, averaged over a 9 px wide strip at that x (so the dash grid does not alias). Shows how the bands move.
# usage: python coltime.py <out.png> <wide> x1 x2 ...   (add 'cap' as the first x to read this piece's capture instead)
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
out, wide = sys.argv[1], int(sys.argv[2])
args = sys.argv[3:]
which = 'ref'
if args and args[0] == 'cap':
    which, args = 'cap', args[1:]
xs = [int(a) for a in args]
N = 90


def path(f):
    return f'{here}/../ref/f{f:02d}.png' if which == 'ref' else f'{here}/../renders/frame_{f:03d}.png'


frames = [np.asarray(Image.open(path(f)).convert('RGB')).astype(float) for f in range(N)]
H = frames[0].shape[0]
sheet = np.full((H, len(xs) * (N * wide + 6), 3), [255.0, 255.0, 0.0])
for k, x in enumerate(xs):
    for f, a in enumerate(frames):
        col = a[:, max(0, x - 4):x + 5].mean(axis=1)
        x0 = k * (N * wide + 6) + f * wide
        sheet[:, x0:x0 + wide] = col[:, None, :]
Image.fromarray(np.clip(sheet, 0, 255).astype(np.uint8)).save(out)
print(out, sheet.shape)
