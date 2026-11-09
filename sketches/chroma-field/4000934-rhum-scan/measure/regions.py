"""Grain sigma (display 0-255, per channel and mono) in five colour regions, reference against ours.
python sketches/chroma-field/4000934-rhum-scan/measure/regions.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
BOXES = {'red': (200, 235, 460, 262), 'navy': (180, 5, 280, 30), 'green': (400, 20, 470, 80),
         'violet': (20, 90, 120, 140), 'pink': (220, 150, 320, 180), 'pale rim': (150, 130, 260, 160)}


def grain(folder, pattern):
    out = {k: [] for k in BOXES}
    for fp in sorted(folder.glob(pattern))[:29]:
        img = Image.open(fp).convert('RGB')
        a = np.asarray(img).astype(np.float64)
        b = np.asarray(img.filter(ImageFilter.GaussianBlur(4))).astype(np.float64)
        r = a - b
        for k, (x0, y0, x1, y1) in BOXES.items():
            c = r[y0:y1, x0:x1]
            out[k].append([*c.reshape(-1, 3).std(0), c.mean(-1).std(), *a[y0:y1, x0:x1].reshape(-1, 3).mean(0)])
    return {k: np.mean(v, 0) for k, v in out.items()}


ref = grain(HERE / 'gif', 'f_*.png')
ours = grain(HERE.parent / 'renders', 'frame_*.png')
print('%-9s %-28s %-28s %s' % ('region', 'ref sigma r g b | mono', 'ours sigma r g b | mono', 'mean colour ref / ours'))
for k in BOXES:
    a, b = ref[k], ours[k]
    print('%-9s %5.1f %5.1f %5.1f | %5.1f    %5.1f %5.1f %5.1f | %5.1f    #%02x%02x%02x / #%02x%02x%02x' % (
        k, *a[:4], *b[:4], *np.round(a[4:]).astype(int), *np.round(b[4:]).astype(int)))
