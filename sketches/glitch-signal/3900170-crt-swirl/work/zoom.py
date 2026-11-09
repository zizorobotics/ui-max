# Zoom of one frame (reference or capture), nearest neighbour, and the luma's dominant ridge period and direction in the
# crop (2D FFT peak). usage: python zoom.py <frame> <x> <y> <w> <h> <scale> <out.png> [ref|cap]
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
f, x, y, w, h, s = (int(a) for a in sys.argv[1:7])
out = sys.argv[7]
which = sys.argv[8] if len(sys.argv) > 8 else 'ref'
path = f'{here}/../ref/f{f:02d}.png' if which == 'ref' else f'{here}/../renders/frame_{f:03d}.png'
im = Image.open(path).convert('RGB')
crop = im.crop((x, y, x + w, y + h))
crop.resize((w * s, h * s), Image.NEAREST).save(out)
L = np.asarray(crop).astype(float) @ np.array([0.2126, 0.7152, 0.0722]) / 255.0
L = L - L.mean()
win = np.outer(np.hanning(h), np.hanning(w))
F = np.abs(np.fft.fftshift(np.fft.fft2(L * win))) ** 2
cyx = np.array(F.shape) // 2
yy, xx = np.mgrid[0:F.shape[0], 0:F.shape[1]]
fy, fx = (yy - cyx[0]) / h, (xx - cyx[1]) / w
fr = np.hypot(fx, fy)
F[fr < 1.0 / 30] = 0
k = np.unravel_index(np.argmax(F), F.shape)
per = 1.0 / fr[k]
ang = np.degrees(np.arctan2(fy[k], fx[k]))
print('luma std %.3f' % L.std(), 'ridge period %.1f px' % per, 'wave vector angle %.0f deg (ridges run at %.0f deg)' % (ang, ang + 90))
print(out)
