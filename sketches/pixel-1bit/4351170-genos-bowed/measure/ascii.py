"""Print a region of measure/art.npy (1 = white) as ASCII: '#' for the ink, '.' for the ground, with row numbers and a
column ruler. usage: python ascii.py <measure dir> x0 y0 x1 y1 [--ink black|white]"""
import sys
from pathlib import Path

import numpy as np

d = Path(sys.argv[1])
x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6])
ink_white = '--ink' in sys.argv and sys.argv[sys.argv.index('--ink') + 1] == 'white'
a = np.load(d / 'art.npy')
ink = (a == 1) if ink_white else (a == 0)
print('     ' + ''.join(str((x // 10) % 10) for x in range(x0, x1 + 1)))
print('     ' + ''.join(str(x % 10) for x in range(x0, x1 + 1)))
for y in range(y0, y1 + 1):
    print(f'{y:4d} ' + ''.join('#' if ink[y, x] else '.' for x in range(x0, x1 + 1)))
