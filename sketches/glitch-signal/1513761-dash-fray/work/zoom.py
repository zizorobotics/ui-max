# Zoom of one reference frame (nearest neighbour), and the dash grid's pitch along x and y by autocorrelation of the
# luma inside the crop. usage: python zoom.py <frame> <x> <y> <w> <h> <scale> <out.png>
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
f, x, y, w, h, s = (int(a) for a in sys.argv[1:7])
out = sys.argv[7]
im = Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB')
crop = im.crop((x, y, x + w, y + h))
crop.resize((w * s, h * s), Image.NEAREST).save(out)
a = np.asarray(crop).astype(float) / 255.0
L = a @ np.array([0.2126, 0.7152, 0.0722])


def ac(v, maxlag):
    v = v - v.mean()
    r = [float((v[:-k] * v[k:]).mean() / (v * v).mean()) for k in range(1, maxlag)]
    return r


rx = np.mean([ac(L[r], 16) for r in range(h)], axis=0)
ry = np.mean([ac(L[:, c], 16) for c in range(w)], axis=0)
print('x autocorr lag1..15', ' '.join(f'{v:.2f}' for v in rx))
print('y autocorr lag1..15', ' '.join(f'{v:.2f}' for v in ry))
print(out)
