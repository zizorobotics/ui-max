"""Each letter's face box (the six face colours) in the reference and in our render, by the letters' column ranges.
    python sketches/chrome-logo/32412051-scoopex/measure/boxes.py
"""
import numpy as np
from PIL import Image

REF = 'collection/arena/demoscene-logos/32412051-amber-v-png/original.png'
OURS = 'sketches/chrome-logo/32412051-scoopex/renders/frame_000.png'
FACE = ['#f0f0f0', '#e8e2cb', '#f0d4b7', '#e7c8b7', '#dcb7af', '#d5acac']
COLS = {'S': (2, 84), 'C+o': (84, 306), 'O': (308, 428), 'P': (432, 510), 'E': (510, 614), 'X': (614, 690)}
def faces(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(int)
    code = a[..., 0] * 65536 + a[..., 1] * 256 + a[..., 2]
    m = np.isin(code, [int(h[1:], 16) for h in FACE])
    m[350:, 680:] = False
    return m, a
for name, path in (('ref', REF), ('ours', OURS)):
    m, a = faces(path)
    row = []
    for k, (x0, x1) in COLS.items():
        ys, xs = np.nonzero(m[:, x0:x1])
        row.append(f'{k}: y {ys.min()}-{ys.max() + 1} n {len(xs)}' if len(xs) else f'{k}: none')
    lum = a[m].mean(0).round(0).tolist() if m.any() else None
    print(name, ' | '.join(row), '| face mean rgb', lum)
