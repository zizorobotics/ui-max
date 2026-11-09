"""Time-mean of the gif's first loop (frames 0-85) and of each phase, saved as images; and the mean colour of a
6 x 4 grid of cells per phase. python sketches/chroma-field/29855773-heat-halo/measure/mean.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
A = np.stack([np.asarray(Image.open(HERE / 'gif' / ('f_%03d.png' % t)).convert('RGB')).astype(np.float64) for t in range(86)])
phases = {'all': range(0, 86), 'heat': range(0, 29), 'pale': range(29, 46), 'red': range(46, 86)}
for name, rng in phases.items():
    m = A[list(rng)].mean(0)
    Image.fromarray(np.clip(m, 0, 255).astype(np.uint8)).save(HERE / ('mean_%s.png' % name))
    print(name)
    H, W = m.shape[:2]
    for j in range(4):
        cells = []
        for k in range(6):
            c = m[j * H // 4:(j + 1) * H // 4, k * W // 6:(k + 1) * W // 6].reshape(-1, 3).mean(0)
            cells.append('#%02x%02x%02x' % tuple(np.round(c).astype(int)))
        print('   ' + ' '.join(cells))
# how much of each frame is ground (dark), on average per phase
for name, rng in phases.items():
    dark = (A[list(rng)].max(-1) < 40).mean()
    print('%-5s dark share %.2f' % (name, dark))
