# Tone check, reference vs capture over the captured frames (every third): mean luma, the luma and colour of the lit
# share (top 30 %), the dark share (bottom 40 %), and the time-mean images' difference by 50 px cells (mean abs luma).
# usage: python means.py
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
W = np.array([0.2126, 0.7152, 0.0722])
fr = list(range(0, 90, 3))
R = np.stack([np.asarray(Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB')).astype(float) / 255.0 for f in fr])
C = np.stack([np.asarray(Image.open(f'{here}/../renders/frame_{f:03d}.png').convert('RGB')).astype(float) / 255.0 for f in fr])
for name, A in (('ref', R), ('ours', C)):
    L = A @ W
    flat = A.reshape(-1, 3)
    Lf = L.reshape(-1)
    hi = Lf > np.percentile(Lf, 70)
    lo = Lf < np.percentile(Lf, 40)
    print(name, 'mean luma %.3f' % Lf.mean(), '| top30%% luma %.3f rgb %s' % (Lf[hi].mean(), np.round(flat[hi].mean(axis=0), 3)),
          '| bottom40%% luma %.3f rgb %s' % (Lf[lo].mean(), np.round(flat[lo].mean(axis=0), 3)))
mr, mc = (R @ W).mean(axis=0), (C @ W).mean(axis=0)
cells = np.abs(mr - mc)[:500, :500].reshape(10, 50, 10, 50).mean(axis=(1, 3))
print('time-mean |dL| by 50 px cell (rows top to bottom):')
for row in cells:
    print(' '.join(f'{v:.2f}' for v in row))
print('signed mean (ours - ref) by row of cells:', ' '.join(f'{v:+.2f}' for v in (mc - mr).reshape(10, 50, 500).mean(axis=(1, 2))))
