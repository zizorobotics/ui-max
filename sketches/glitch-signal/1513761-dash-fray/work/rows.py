# Row centres of the dash lattice: local maxima of the row profile (mean luma over x in [60, 440]) inside lit bands, for a
# few frames; fits pitch and phase (y = row0 + k * pitch) by least squares on the maxima. usage: python rows.py
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
W = np.array([0.2126, 0.7152, 0.0722])
ys = []
for f, (y0, y1) in [(0, (140, 190)), (0, (270, 330)), (30, (60, 115)), (30, (170, 250)), (60, (70, 155)), (60, (215, 275))]:
    a = np.asarray(Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB')).astype(float) / 255.0
    prof = (a @ W)[:, 60:440].mean(axis=1)
    m = [y for y in range(y0 + 1, y1 - 1) if prof[y] > prof[y - 1] and prof[y] >= prof[y + 1]]
    # sub-pixel peak by a parabola through the three samples
    sub = []
    for y in m:
        l, c, r = prof[y - 1], prof[y], prof[y + 1]
        den = l - 2 * c + r
        sub.append(y + (0.5 * (l - r) / den if den != 0 else 0.0))
    print(f'f{f:02d}', ' '.join(f'{v:.2f}' for v in sub))
    ys += sub
ys = np.array(ys)
# fit: for a trial pitch, the phase is the circular mean of ys mod pitch; pick the pitch with the tightest residual
best = None
for pitch in np.arange(3.40, 3.80, 0.002):
    ang = 2 * np.pi * ys / pitch
    c, s = np.cos(ang).mean(), np.sin(ang).mean()
    R = np.hypot(c, s)
    if best is None or R > best[0]:
        best = (R, pitch, (np.arctan2(s, c) / (2 * np.pi) * pitch) % pitch)
print('pitch %.3f phase %.2f coherence %.3f' % (best[1], best[2], best[0]))
