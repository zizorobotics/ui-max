"""Ours against the gif, the numbers the eye uses here: mean colour, lit share, black share, and the warm centre.

  python sketches/dither-1bit/5152579-weave-field/stats.py
"""
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent


def load(paths):
    return np.stack([np.array(Image.open(p).convert("RGB")).astype(float) for p in paths])


ref = load([HERE / "ref" / f"f{i:02d}.png" for i in range(25)])
ours = load(sorted((HERE / "renders").glob("frame_*.png")))
for name, a in (("ref ", ref), ("ours", ours)):
    luma = (0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]) / 255.0
    H, W = luma.shape[1:]
    centre = a[:, H // 3:2 * H // 3, W // 3:2 * W // 3].reshape(-1, 3).mean(0)
    rim = np.concatenate([a[:, :H // 6].reshape(-1, 3), a[:, -H // 6:].reshape(-1, 3)]).mean(0)
    lit = luma > 0.1
    litc = a[lit].mean(0)
    print(f"{name} mean {np.round(a.reshape(-1, 3).mean(0), 1).tolist()}  lit {lit.mean():.3f}  black {(a.sum(3) == 0).mean():.3f}"
          f"  lit colour {np.round(litc, 1).tolist()}  centre {np.round(centre, 1).tolist()}  rim {np.round(rim, 1).tolist()}"
          f"  frame luma sd {luma.reshape(len(a), -1).mean(1).std():.4f}")
