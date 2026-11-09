"""Time-mean colour per cell (6 x 4), reference (all 171 frames) against ours (the captured frames), with the
lightness difference (ours - ref, 0-255 luma). python sketches/chroma-field/29855773-heat-halo/measure/cells.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent


def mean_of(files):
    acc = None
    for f in files:
        a = np.asarray(Image.open(f).convert('RGB')).astype(np.float64)
        acc = a if acc is None else acc + a
    return acc / len(files)


ref = mean_of(sorted((HERE / 'gif').glob('f_*.png')))
ours = mean_of(sorted((HERE.parent / 'renders').glob('frame_*.png')))
H, W = ref.shape[:2]
lum = np.array([0.2126, 0.7152, 0.0722])
for j in range(4):
    row = []
    for k in range(6):
        sl = (slice(j * H // 4, (j + 1) * H // 4), slice(k * W // 6, (k + 1) * W // 6))
        r, o = ref[sl].reshape(-1, 3).mean(0), ours[sl].reshape(-1, 3).mean(0)
        row.append('#%02x%02x%02x/#%02x%02x%02x %+4d' % (*np.round(r).astype(int), *np.round(o).astype(int), int(round((o - r) @ lum))))
    print('  '.join(row))
