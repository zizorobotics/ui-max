# Column profile of the tower photo: per 4 px column bin, the mean colour, the pinkness (R - G) at the top and bottom,
# the y where the wall turns from pink to green (first row block, scanning down, whose pinkness drops below half the
# column's top pinkness), and a darkness measure (dark slots). usage: python columns.py <bin>
import sys
import numpy as np
from PIL import Image

src = 'collection/arena/glitch-6l4oe1s6un0/6319988-urban-eclectic-mysterious-high-rise/original.jpg'
im = np.asarray(Image.open(src).convert('RGB'), dtype=np.float32)
H, W, _ = im.shape
b = int(sys.argv[1]) if len(sys.argv) > 1 else 4
pink = im[:, :, 0] - im[:, :, 1]
lum = im.mean(axis=2)
print('x    meanRGB        pinkTop pinkBot split  lum')
for x in range(0, W, b):
    col = pink[:, x:x + b].mean(axis=1)
    # smooth over 12 rows so windows do not count
    k = np.ones(12) / 12
    cs = np.convolve(col, k, mode='same')
    top = cs[20:120].mean()
    bot = cs[H - 120:H - 20].mean()
    split = -1
    if top > 12:
        thr = (top + bot) / 2
        below = np.where(cs[40:] < thr)[0]
        split = int(below[0] + 40) if len(below) else -1
    m = im[:, x:x + b].reshape(-1, 3).mean(axis=0)
    print(f'{x:4d} {int(m[0]):3d},{int(m[1]):3d},{int(m[2]):3d}   {top:6.1f} {bot:6.1f}  {split:4d}  {lum[:, x:x + b].mean():5.1f}')
