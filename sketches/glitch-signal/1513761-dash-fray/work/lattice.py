# The dash lattice inside a lit band: 2D autocorrelation (FFT) of the luma in a crop, its strongest peaks (dx, dy) for
# small lags, and the mean dash profile (luma along x and along y folded on the measured pitches).
# usage: python lattice.py <frame> <x0> <y0> <x1> <y1> [ref|cap]
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
f, x0, y0, x1, y1 = (int(a) for a in sys.argv[1:6])
which = sys.argv[6] if len(sys.argv) > 6 else 'ref'
path = f'{here}/../ref/f{f:02d}.png' if which == 'ref' else f'{here}/../renders/frame_{f:03d}.png'
a = np.asarray(Image.open(path).convert('RGB')).astype(float) / 255.0
L = (a @ np.array([0.2126, 0.7152, 0.0722]))[y0:y1, x0:x1]
print('crop luma mean', round(float(L.mean()), 3), 'p10', round(float(np.percentile(L, 10)), 3), 'p90', round(float(np.percentile(L, 90)), 3), 'max', round(float(L.max()), 3))
print('rgb mean', [round(float(v), 3) for v in a[y0:y1, x0:x1].reshape(-1, 3).mean(axis=0)])
print('rgb of brightest 10%', [round(float(v), 3) for v in a[y0:y1, x0:x1].reshape(-1, 3)[L.reshape(-1) > np.percentile(L, 90)].mean(axis=0)])
v = L - L.mean()
F = np.fft.fft2(v, s=(2 * v.shape[0], 2 * v.shape[1]))
ac = np.real(np.fft.ifft2(F * np.conj(F)))
ac /= ac[0, 0]
peaks = []
for dy in range(0, 9):
    for dx in range(-12, 13):
        if dy == 0 and dx <= 0:
            continue
        peaks.append((float(ac[dy % ac.shape[0], dx % ac.shape[1]]), dx, dy))
peaks.sort(reverse=True)
print('top autocorr peaks (r, dx, dy):', ', '.join(f'({r:.2f},{dx},{dy})' for r, dx, dy in peaks[:12]))
for dy in range(0, 9):
    print('dy', dy, ' '.join(f'{ac[dy % ac.shape[0], dx % ac.shape[1]]:+.2f}' for dx in range(-8, 9)))
