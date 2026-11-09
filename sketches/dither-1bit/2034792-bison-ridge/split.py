"""The bison's columns do not roll whole: the legs and hooves stay put and only the part above a gap falls into it (the gif's
bottom keeps its hooves, its gaps between the legs close). For each column, given its fall D (rolls.json), the split row s
that best explains the last frame: rows above s + D come from D rows higher in frame 0 (white above the top), rows from
s + D down are frame 0 as it was.

  python sketches/dither-1bit/2034792-bison-ridge/split.py      prints the fit; writes split.json
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ink = lambda i: (np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("L")) < 128)
S, F = ink(0), ink(305)
H, W = S.shape
D = np.array(json.loads((HERE / "rolls.json").read_text(encoding="utf-8"))["d"]["305"])
blank = S.sum(0) == 0
D = np.where(blank, 0, np.mod(D, H))
splits, roll_fit, split_fit = [], [], []
for x in range(W):
    d = int(D[x])
    shifted = np.zeros(H, bool)
    if d < H:
        shifted[d:] = S[:H - d, x]
    M = (shifted == F[:, x]).astype(int)             # rows explained by the fall
    K = (S[:, x] == F[:, x]).astype(int)             # rows explained by staying
    cm = np.concatenate([[0], np.cumsum(M)])
    ck = np.concatenate([[0], np.cumsum(K)])
    # boundary b = s + d in 0..H: rows < b fell, rows >= b stayed
    score = cm + (ck[-1] - ck)
    b = int(np.argmax(score))
    splits.append(max(0, b - d))
    split_fit.append(score[b] / H)
    rolled = np.roll(S[:, x], d)
    roll_fit.append(float((rolled == F[:, x]).mean()))
splits = np.array(splits)
print(f"explained: whole-column roll {np.mean(roll_fit):.4f}, fall above a split {np.mean(split_fit):.4f}"
      f" (worst column {np.min(split_fit):.3f})")
print("split rows every 30 columns:", splits[::30].tolist())
(HERE / "split.json").write_text(json.dumps({"D": D.tolist(), "split": splits.tolist()}), encoding="utf-8")
