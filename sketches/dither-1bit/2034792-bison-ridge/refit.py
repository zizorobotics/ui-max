"""Refit each column's fall D and split s jointly against several frames of the gif (frames 30, 90, 150, 305): the piece's
model is d(t) = min(t, D), the part above s falls d, the rest stays. Columns whose roll-based D was ambiguous (thin tail
strands, near-blank columns) get the D that explains the whole timeline. Writes split.json (make.py reads it).

  python sketches/dither-1bit/2034792-bison-ridge/refit.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ink = lambda i: (np.array(Image.open(HERE / "ref" / f"f{i:03d}.png").convert("L")) < 128)
S = ink(0)
H, W = S.shape
FR = [30, 90, 150, 305]
Fs = [ink(i) for i in FR]
old = json.loads((HERE / "split.json").read_text(encoding="utf-8"))
Dmax = 320
Ds = np.arange(0, Dmax + 1)
newD, newS, gain = [], [], []


def predict(col, s, d):
    out = col.copy()
    b = min(H, s + d)
    if b > 0:
        src = np.zeros(H, bool)
        if d < H:
            src[d:] = col[:H - d]
        out[:b] = src[:b]
    return out


for x in range(W):
    col = S[:, x]
    if not col.any():
        newD.append(0); newS.append(H); gain.append(0.0)
        continue
    best = (-1, 0, H)
    for D in Ds:
        # the split from the last frame for this D (the cumsum trick), then the whole timeline's score
        shifted = np.zeros(H, bool)
        shifted[D:] = col[:H - D]
        M = (shifted == Fs[-1][:, x]).astype(int)
        K = (col == Fs[-1][:, x]).astype(int)
        score = np.concatenate([[0], np.cumsum(M)]) + (K.sum() - np.concatenate([[0], np.cumsum(K)]))
        b = int(np.argmax(score))
        s = max(0, b - D)
        tot = sum(int((predict(col, s, min(t, int(D))) == F[:, x]).sum()) for t, F in zip(FR, Fs))
        if tot > best[0]:
            best = (tot, int(D), s)
    o = sum(int((predict(col, old["split"][x], min(t, old["D"][x])) == F[:, x]).sum()) for t, F in zip(FR, Fs))
    newD.append(best[1]); newS.append(best[2]); gain.append((best[0] - o) / (H * len(FR)))
gain = np.array(gain)
changed = [x for x in range(W) if newD[x] != old["D"][x]]
print(f"columns refit: {len(changed)} changed D; mean gain {gain.mean():.5f}; biggest gains at",
      [(int(x), round(float(gain[x]), 3), old["D"][x], newD[x]) for x in np.argsort(-gain)[:8]])
(HERE / "split.json").write_text(json.dumps({"D": newD, "split": newS, "fit": "refit.py: frames 30, 90, 150, 305"}), encoding="utf-8")
