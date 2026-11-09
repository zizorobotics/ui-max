"""Pixel agreement of each captured frame with the gif's frame of the same number (ink below 128 on both sides).

  python sketches/dither-1bit/2034792-bison-ridge/agree.py
"""
import re
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
rows = []
for p in sorted((HERE / "renders").glob("frame_*.png")):
    i = int(re.findall(r"\d+", p.stem)[-1])
    ours = np.array(Image.open(p).convert("L")) < 128
    ref = np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("L")) < 128
    rows.append((i, float((ours == ref).mean()), float((np.array(Image.open(p).convert("RGB")).astype(int)
                                                       == np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("RGB")).astype(int)).all(2).mean())))
a = np.array([r[1] for r in rows])
e = np.array([r[2] for r in rows])
print(f"{len(rows)} frames: ink agreement mean {a.mean():.4f}, min {a.min():.4f} (frame {rows[int(a.argmin())][0]}); exact colour agreement mean {e.mean():.4f}")
print("by frame:", [(r[0], round(r[1], 3)) for r in rows[::10]])
