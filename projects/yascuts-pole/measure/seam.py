# Make faint steps in a dark picture visible: cut a region and stretch its levels (value × gain, about a pivot), to
# look for a seam where the film's frame meets the page. Also prints the mean colour of small patches across it.
#   python projects/yascuts-pole/measure/seam.py in.png out.png x y w h [gain]
import sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
x, y, w, h = [int(v) for v in sys.argv[3:7]]
gain = float(sys.argv[7]) if len(sys.argv) > 7 else 8.0
img = Image.open(src).convert('RGB').crop((x, y, x + w, y + h))
px = img.load()
# the pivot: the picture's median level, so the wall stays mid grey and small differences spread out
vals = sorted(sum(px[i, j]) / 3 for i in range(0, w, 4) for j in range(0, h, 4))
pivot = vals[len(vals) // 2]
out = img.point(lambda v: max(0, min(255, int(128 + (v - pivot) * gain))))
out.save(dst)
cols = 12
row = []
for c in range(cols):
    x0 = int(w * c / cols)
    patch = [px[i, j] for i in range(x0, min(w, x0 + 12)) for j in range(h // 2 - 6, h // 2 + 6)]
    row.append(tuple(round(sum(p[k] for p in patch) / len(patch), 1) for k in range(3)))
print(dst, 'pivot', round(pivot, 1))
print('  across the middle:', ' '.join(f'{r[0]:.0f},{r[1]:.0f},{r[2]:.0f}' for r in row))
