"""The slider panel of arena-9602191: rows of light bar pixels (their y range and x extent) and the dark track, over
all frames' mean (the panel does not move). python sketches/chroma-field/9602191-drip-lobes/measure/panel.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
A = np.stack([np.asarray(Image.open(f).convert('RGB')).astype(np.float64) for f in sorted((HERE / 'gif').glob('f_*.png'))])
M = A.mean(0)
L = M @ np.array([0.2126, 0.7152, 0.0722])
P = L[:, :200]
light = P > 185
dark = P < 45
rows = np.where(light.sum(1) >= 4)[0]
groups = []
for y in rows:
    if groups and y - groups[-1][-1] <= 1:
        groups[-1].append(y)
    else:
        groups.append([y])
for g in groups:
    ys = slice(g[0], g[-1] + 1)
    xs = np.where(light[ys].any(0))[0]
    xd = np.where(dark[ys].sum(0) >= max(1, len(g) // 2))[0]
    print('rows %3d-%3d  light x %3d-%3d (%d px)  dark x %s' % (g[0], g[-1], xs.min(), xs.max(), len(xs), '%d-%d' % (xd.min(), xd.max()) if len(xd) else '-'))
# the panel's edge: where the darkened area ends (mean luma by column)
col = L.mean(0)
print('mean luma by column 180-215:', ' '.join('%d:%.0f' % (x, col[x]) for x in range(180, 216, 2)))
print('panel colour (mean of x 150-190 away from bars):', '#%02x%02x%02x' % tuple(np.round(np.median(M[:, 150:190].reshape(-1, 3), 0)).astype(int)))
print('pattern colour (median of x 300-700):', '#%02x%02x%02x' % tuple(np.round(np.median(M[:, 300:700].reshape(-1, 3), 0)).astype(int)))
