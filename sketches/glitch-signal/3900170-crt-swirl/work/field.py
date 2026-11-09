# The swirl's colour field off frame 0, coarse: blur (sigma 3 px) away the ridges, HSV, and store the hue as a vector
# scaled by saturation plus the value: R = 0.5 + 0.5 s cos(2 pi h), G = 0.5 + 0.5 s sin(2 pi h), B = v, at 125 x 92
# (4 px cells) -> ../field.png. The shader turns the hue by the measured cycle. Also prints the tube's extent off the
# time mean (lit where mean luma > 0.06) for the mask. Run from the repo root:
#   python sketches/glitch-signal/3900170-crt-swirl/work/field.py
import numpy as np
from PIL import Image, ImageFilter

here = 'sketches/glitch-signal/3900170-crt-swirl'
for frame, name in ((0, 'field.png'), (10, 'field10.png'), (21, 'field21.png'), (30, 'field30.png')):   # four keys of the field
    a = np.asarray(Image.open(f'{here}/ref/f{frame:02d}.png').convert('RGB').filter(ImageFilter.GaussianBlur(3))).astype(float) / 255.0
    mx, mn = a.max(axis=2), a.min(axis=2)
    d = np.maximum(mx - mn, 1e-6)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6.0
    s = (mx - mn) / np.maximum(mx, 1e-6)
    v = mx
    img = np.stack([0.5 + 0.5 * s * np.cos(2 * np.pi * h), 0.5 + 0.5 * s * np.sin(2 * np.pi * h), v], -1)
    small = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((125, 92), Image.BOX)
    small.save(f'{here}/{name}')
    print(name, small.size, 'sat mean %.2f value mean %.2f' % (s.mean(), v.mean()))
W = np.array([0.2126, 0.7152, 0.0722])
mean = sum(np.asarray(Image.open(f'{here}/ref/f{f:02d}.png').convert('RGB')).astype(float) / 255.0 @ W for f in range(39)) / 39
lit = mean > 0.06
ys, xs = np.nonzero(lit)
print('tube extent x %d..%d y %d..%d' % (xs.min(), xs.max(), ys.min(), ys.max()))
for yrow in (2, 5, 10, 20, 40, 184, 330, 350, 358, 364):
    row = np.nonzero(lit[yrow])[0]
    print('row', yrow, 'lit x', (row.min(), row.max()) if len(row) else None)
for xcol in (3, 10, 30, 250, 470, 490, 496):
    col = np.nonzero(lit[:, xcol])[0]
    print('col', xcol, 'lit y', (col.min(), col.max()) if len(col) else None)
print('mean luma inside the tube %.3f' % mean[lit].mean())
