"""Vertical profiles of the pink (paper G minus G, 3x3 mean) down a few stroke columns, y 330-440."""
import numpy as np
from PIL import Image

ROOT = 'C:/Users/ASUS/Documents/Claude/UI-Design/'
REF = ROOT + 'collection/arena/procedural-aesthetics/2122734-photographic-paintings/original.jpg'
a = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
m = 237.0 - a[..., 1]
cols = (75, 100, 117, 140, 165, 190, 215, 240, 270, 305)
print('   y ' + ''.join('%6d' % c for c in cols))
for y in range(330, 442, 4):
    print('%4d ' % y + ''.join('%6.0f' % m[y - 1:y + 2, c - 1:c + 2].mean() for c in cols))
