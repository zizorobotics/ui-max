"""Split faces.png into one mask per letter (connected components, specks merged into the nearest letter), each cropped
to a square centred on its letter, and print each letter's text3d framing (size = the crop's world height, position =
its centre in world units, the frame 2 units tall).
    python sketches/chrome-logo/32412051-scoopex/measure/split.py
"""
import json
import numpy as np
from PIL import Image

D = 'sketches/chrome-logo/32412051-scoopex'
m = np.asarray(Image.open(f'{D}/faces.png').convert('L')) > 127
H, W = m.shape
lab = np.zeros((H, W), int)
n = 0
for y0, x0 in zip(*np.nonzero(m)):
    if lab[y0, x0]:
        continue
    n += 1
    st = [(y0, x0)]
    lab[y0, x0] = n
    while st:
        y, x = st.pop()
        for yy in (y - 1, y, y + 1):
            for xx in (x - 1, x, x + 1):
                if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n
                    st.append((yy, xx))
comps = []
for k in range(1, n + 1):
    ys, xs = np.nonzero(lab == k)
    comps.append({'k': k, 'n': len(xs), 'cx': xs.mean(), 'cy': ys.mean(), 'box': [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]})
big = sorted([c for c in comps if c['n'] >= 400], key=lambda c: c['cx'])
print('components', n, 'letters', len(big), [(c['n'], c['box']) for c in big])
owner = {c['k']: c['k'] for c in big}
for c in comps:
    if c['n'] < 400:
        near = min(big, key=lambda b: (b['cx'] - c['cx']) ** 2 + (b['cy'] - c['cy']) ** 2)
        owner[c['k']] = near['k']
out = []
for i, b in enumerate(big):
    mine = np.isin(lab, [k for k, o in owner.items() if o == b['k']])
    ys, xs = np.nonzero(mine)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    side = int(max(x1 - x0, y1 - y0) + 40)
    side += side % 2
    sx0, sy0 = int(round(cx - side / 2)), int(round(cy - side / 2))
    crop = np.zeros((side, side), np.uint8)
    for y, x in zip(ys, xs):
        crop[y - sy0, x - sx0] = 255
    Image.fromarray(crop).save(f'{D}/letter{i}.png')
    ccx, ccy = sx0 + side / 2, sy0 + side / 2
    out.append({'i': i, 'file': f'letter{i}.png', 'px': int(len(xs)), 'box': [int(x0), int(y0), int(x1), int(y1)],
                'size': round(side * 2 / H, 5), 'position': [round((ccx - W / 2) / (H / 2), 5), round((H / 2 - ccy) / (H / 2), 5), 0]})
json.dump(out, open(f'{D}/measure/letters.json', 'w'), indent=1)
print(json.dumps(out))
