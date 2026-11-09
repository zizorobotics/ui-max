"""The emulsion's lower edge per column: the first y >= 360 where blue (3x3 mean) stays above 240 (border white),
then the strokes as runs of nearly equal edge."""
import json
import numpy as np
from PIL import Image

ROOT = 'C:/Users/ASUS/Documents/Claude/UI-Design/'
REF = ROOT + 'collection/arena/procedural-aesthetics/2122734-photographic-paintings/original.jpg'
a = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
B = a[..., 2]
Bs = (B[:-2] + B[1:-1] + B[2:]) / 3
Bs = (Bs[:, :-2] + Bs[:, 1:-1] + Bs[:, 2:]) / 3  # pixel (y+1, x+1)
edge = {}
for x in range(28, 349):
    col = Bs[:, x - 1]
    e = 0
    for y in range(360, 460):
        if col[y - 1:y + 5].min() > 240:
            e = y
            break
    edge[x] = e
xs = sorted(edge)
print(' '.join('%d:%d' % (x, edge[x]) for x in xs[::3]))
# runs: a new stroke where the edge jumps by more than 5 px between neighbours (a 3-px median first)
med = {x: int(np.median([edge.get(x + k, edge[x]) for k in (-1, 0, 1)])) for x in xs}
runs = []
start = xs[0]
for x0, x1 in zip(xs[:-1], xs[1:]):
    if abs(med[x1] - med[x0]) > 5:
        runs.append((start, x0))
        start = x1
runs.append((start, xs[-1]))
out = []
for r0, r1 in runs:
    vals = [med[x] for x in range(r0, r1 + 1)]
    out.append([r0, r1, float(np.median(vals)), float(np.std(vals))])
    print('stroke x %3d-%3d  edge %.0f (sd %.1f)' % (r0, r1, np.median(vals), np.std(vals)))
json.dump({'edge': edge, 'runs': out}, open(ROOT + 'sketches/chroma-field/2122734-orb-run/measure/edge.json', 'w'))
