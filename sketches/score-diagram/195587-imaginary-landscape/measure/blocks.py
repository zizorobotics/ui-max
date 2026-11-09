"""Mean darkness (paper - grey) per score block and outside them, reference against render (paper-ink-2).
python blocks.py <ref> <render>"""
import sys
import numpy as np
from PIL import Image

BLOCKS = {  # x, y, w, h: the score items' rects (fan-written)
    'A1': (250.5, 56.5, 177, 105), 'A2': (250.5, 173.5, 177, 106),
    'B1': (51.5, 312.75, 175, 106.75), 'B2': (51.5, 430.5, 175, 104),
    'C1': (250.5, 312.75, 177, 106.75), 'C2': (250.5, 431.25, 177, 104.25),
}
res = []
for path in sys.argv[1:3]:
    g = np.asarray(Image.open(path).convert('L')).astype(np.float64)
    paper = np.percentile(g, 90)
    d = np.clip(paper - g, 0, None)
    inside = np.zeros(g.shape, bool)
    row = {}
    for k, (x, y, w, h) in BLOCKS.items():
        x0, y0, x1, y1 = int(x), int(y), int(x + w), int(y + h)
        row[k] = d[y0:y1, x0:x1].mean()
        inside[y0:y1, x0:x1] = True
    row['fan (outside)'] = d[~inside].mean()
    row['all'] = d.mean()
    res.append(row)
for k in res[0]:
    a, b = res[0][k], res[1][k]
    print(f'{k:14s} ref {a:6.2f}  ours {b:6.2f}  ours/ref {b / a:5.2f}')
