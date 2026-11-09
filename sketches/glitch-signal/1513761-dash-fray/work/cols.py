# Dash centres along single rows of the lattice (rows at y = 3.20 + k * 3.578): local maxima of the luma along x on the
# row's nearest pixel line, a pitch fit per row (circular coherence) and each row's phase, to see whether rows share a
# phase, drift, or are random. usage: python cols.py <frame> <k0> <k1>
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
f, k0, k1 = (int(a) for a in sys.argv[1:4])
a = np.asarray(Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB')).astype(float) / 255.0
L = a @ np.array([0.2126, 0.7152, 0.0722])
allx = []
rows = []
for k in range(k0, k1):
    y = 3.20 + k * 3.578
    yi = int(round(y))
    prof = L[yi, 40:460]
    m = []
    for x in range(1, len(prof) - 1):
        if prof[x] > prof[x - 1] and prof[x] >= prof[x + 1] and prof[x] > 0.35:
            l, c, r = prof[x - 1], prof[x], prof[x + 1]
            den = l - 2 * c + r
            m.append(40 + x + (0.5 * (l - r) / den if den != 0 else 0.0))
    rows.append((k, np.array(m)))
    allx += m
allx = np.array(allx)
best = None
for pitch in np.arange(4.8, 6.4, 0.002):
    R = np.mean([np.hypot(np.cos(2 * np.pi * m / pitch).mean(), np.sin(2 * np.pi * m / pitch).mean()) for _, m in rows if len(m) > 10])
    if best is None or R > best[0]:
        best = (R, pitch)
pitch = best[1]
print('pitch %.3f mean per-row coherence %.3f' % (pitch, best[0]))
for k, m in rows:
    if len(m) < 10:
        continue
    ang = 2 * np.pi * m / pitch
    ph = (np.arctan2(np.sin(ang).mean(), np.cos(ang).mean()) / (2 * np.pi) * pitch) % pitch
    print('row', k, 'n', len(m), 'phase %.2f' % ph, 'coh %.2f' % np.hypot(np.cos(ang).mean(), np.sin(ang).mean()))
