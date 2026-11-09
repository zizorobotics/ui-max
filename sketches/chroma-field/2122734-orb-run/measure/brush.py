"""The brushed lower edge: per column, where the pink ends and how strong it is above the end.

python measure/brush.py   -> prints the end line every 2 px and the strokes found; writes measure/brush.json
"""
import json
import numpy as np
from PIL import Image

ROOT = 'C:/Users/ASUS/Documents/Claude/UI-Design/'
REF = ROOT + 'collection/arena/procedural-aesthetics/2122734-photographic-paintings/original.jpg'
a = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
G = a[..., 1]
# the paper's green where nothing is laid, per column (rows 440-450 are below every stroke, inside the border)
cream = np.median(a[20:40, 40:340, 1])
m = cream - G  # magenta density proxy (display units)
ms = (m[:, :-2] + m[:, 1:-1] + m[:, 2:]) / 3  # 3-column smoothing; column x+1
ends = []
for x in range(30, 348):
    col = ms[:, x - 1]
    ys = np.where(col[340:446] > 14)[0]
    yend = 340 + ys[-1] if len(ys) else 0
    above = col[max(yend - 14, 0):max(yend - 3, 1)].mean() if yend else 0
    ends.append((x, int(yend), float(above)))
print('paper G', cream)
for x, ye, ab in ends[::4]:
    print('x %3d  end y %3d  density above %5.1f  %s' % (x, ye, ab, '#' * int(ab / 3)))
# the bristle texture: column-to-column variation of the pink inside a stroke (rows yend-12..yend-4)
rough = []
for x, ye, ab in ends:
    if ye:
        rough.append(m[ye - 12:ye - 3, x].mean())
rough = np.array(rough)
d = np.diff(rough)
print('bristles: column-to-column sd %.2f, level sd %.2f (display units)' % (d.std(), rough.std()))
# the end line's teeth: its column-to-column jumps
e = np.array([ye for _, ye, _ in ends], dtype=float)
j = np.diff(e)
print('end line: jumps |dy| > 4 at', [int(ends[i][0]) for i in np.where(np.abs(j) > 4)[0]])
json.dump({'paperG': float(cream), 'ends': ends}, open(ROOT + 'sketches/chroma-field/2122734-orb-run/measure/brush.json', 'w'))
