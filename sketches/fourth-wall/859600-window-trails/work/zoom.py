# Zoom of one frame (reference or capture), nearest neighbour, with the luma profile along one row and one column of the
# crop printed. usage: python zoom.py <frame> <x> <y> <w> <h> <scale> <out.png> <row> <col> [ref|cap]
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
f, x, y, w, h, s = (int(a) for a in sys.argv[1:7])
out = sys.argv[7]
row, col = int(sys.argv[8]), int(sys.argv[9])
which = sys.argv[10] if len(sys.argv) > 10 else 'ref'
path = f'{here}/../ref/f{f:02d}.png' if which == 'ref' else f'{here}/../renders/frame_{f:03d}.png'
im = Image.open(path).convert('RGB')
im.crop((x, y, x + w, y + h)).resize((w * s, h * s), Image.NEAREST).save(out)
L = np.asarray(im).astype(float) @ np.array([0.2126, 0.7152, 0.0722]) / 255.0
print('row', row, 'x', x, '..', x + w - 1, ':', ' '.join(f'{v:.2f}' for v in L[row, x:x + w]))
print('col', col, 'y', y, '..', y + h - 1, ':', ' '.join(f'{v:.2f}' for v in L[y:y + h, col]))
print(out)
