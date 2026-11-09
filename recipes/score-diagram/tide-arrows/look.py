"""arena-25014376 (noir-line-2): crops for reading the plate. No GPU.

  python sketches/score-diagram/25014376-tide-arrows/look.py grid x0 y0 x1 y1 [zoom] [name]   the reference with a 10 px grid
  python sketches/score-diagram/25014376-tide-arrows/look.py diff x0 y0 x1 y1 [zoom] [name]   reference | ours | difference
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
REF = ROOT / "collection/arena/diagrams-without-context/25014376-d19/original.png"
OURS = HERE / "renders" / "frame_000.png"

mode = sys.argv[1]
x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6])
zoom = int(sys.argv[6]) if len(sys.argv) > 6 else 3
name = sys.argv[7] if len(sys.argv) > 7 else mode
a = np.asarray(Image.open(REF).convert("L"), np.float32)[y0:y1, x0:x1] / 255
if mode == "grid":
    img = np.repeat(np.repeat(np.repeat(a[..., None], 3, -1), zoom, 0), zoom, 1)
    for gx in range(x0 - x0 % 10 + 10, x1, 10):
        c = (gx - x0) * zoom
        img[:, c, :] = np.maximum(img[:, c, :], [0.35, 0, 0] if gx % 50 else [0.9, 0.2, 0.2])
    for gy in range(y0 - y0 % 10 + 10, y1, 10):
        r = (gy - y0) * zoom
        img[r, :, :] = np.maximum(img[r, :, :], [0, 0.3, 0] if gy % 50 else [0.2, 0.9, 0.2])
    out = HERE / "renders" / f"{name}.png"
    out.parent.mkdir(exist_ok=True)
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(out)
    print(out, " bright lines every 50 px (red x, green y) from", x0 - x0 % 50 + 50, y0 - y0 % 50 + 50)
else:
    b = np.asarray(Image.open(OURS).convert("L"), np.float32)[y0:y1, x0:x1] / 255
    d = b - a
    diff = np.stack([np.clip(d, 0, 1), np.clip(-d, 0, 1), np.clip(-d, 0, 1)], -1)
    row = np.concatenate([np.repeat(a[..., None], 3, -1), np.ones((y1 - y0, 4, 3)) * 0.3,
                          np.repeat(b[..., None], 3, -1), np.ones((y1 - y0, 4, 3)) * 0.3, diff], 1)
    img = Image.fromarray((np.clip(row, 0, 1) * 255).astype(np.uint8))
    img = img.resize((img.width * zoom, img.height * zoom), Image.NEAREST)
    out = HERE / "renders" / f"{name}.png"
    img.save(out)
    print(out, " mean |d|", round(float(np.abs(d).mean()), 4), " ours/ref ink", round(float(b.sum() / max(a.sum(), 1e-6)), 4))
