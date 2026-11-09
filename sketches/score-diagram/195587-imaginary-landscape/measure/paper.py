"""Paper level at blank patches, reference vs render (paper-ink-2). python paper.py <ref> <render>"""
import sys
import numpy as np
from PIL import Image

PATCHES = {  # x0, y0, x1, y1: blank paper in the reference
    'top-left': (10, 10, 40, 40), 'top-mid': (150, 10, 200, 40), 'top-right': (440, 10, 470, 40),
    'left-mid': (10, 300, 30, 340), 'centre': (230, 280, 245, 300), 'right-mid': (455, 300, 475, 340),
    'bottom-left': (10, 580, 40, 605), 'bottom-mid': (200, 590, 240, 610), 'bottom-right': (440, 580, 470, 605),
    'title-gap': (60, 60, 200, 80),
}
for path in sys.argv[1:3]:
    g = np.asarray(Image.open(path).convert('RGB')).astype(float)
    row = []
    for k, (x0, y0, x1, y1) in PATCHES.items():
        p = g[y0:y1, x0:x1].reshape(-1, 3)
        row.append(f'{k} {np.median(p[:, 0]):.0f}/{np.median(p[:, 1]):.0f}/{np.median(p[:, 2]):.0f}')
    print(path.split('/')[-1], ' | '.join(row))
