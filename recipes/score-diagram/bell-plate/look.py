"""arena-50121193 (noir-line-2): a crop of the reference beside the same crop of our capture, enlarged, plus their
difference (red: ours brighter, cyan: the reference brighter). No GPU.

  python sketches/score-diagram/50121193-bell-curves/look.py x0 y0 x1 y1 [zoom] [name]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
REF = ROOT / "collection/arena/diagrams-without-context/50121193-d156/original.png"
OURS = HERE / "renders" / "frame_000.png"

x0, y0, x1, y1 = (int(v) for v in sys.argv[1:5])
zoom = int(sys.argv[5]) if len(sys.argv) > 5 else 3
name = sys.argv[6] if len(sys.argv) > 6 else "look"
a = np.asarray(Image.open(REF).convert("L"), np.float32)[y0:y1, x0:x1] / 255
b = np.asarray(Image.open(OURS).convert("L"), np.float32)[y0:y1, x0:x1] / 255
d = b - a
diff = np.stack([np.clip(d, 0, 1), np.clip(-d, 0, 1), np.clip(-d, 0, 1)], -1)
row = np.concatenate([np.repeat(a[..., None], 3, -1), np.ones((y1 - y0, 4, 3)) * 0.3,
                      np.repeat(b[..., None], 3, -1), np.ones((y1 - y0, 4, 3)) * 0.3, diff], 1)
img = Image.fromarray((np.clip(row, 0, 1) * 255).astype(np.uint8))
img = img.resize((img.width * zoom, img.height * zoom), Image.NEAREST)
out = HERE / "renders" / f"{name}.png"
img.save(out)
print(out, " mean |d|", round(float(np.abs(d).mean()), 4), " ours-ref ink", round(float(b.sum() - a.sum()), 1),
      " ours/ref", round(float(b.sum() / max(a.sum(), 1e-6)), 4))
