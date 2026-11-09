"""Measure arena-10025454's dash lattice: pitch vectors by autocorrelation, then the mean dash folded over all cells.

    python sketches/type-ascii/10025454-dash-alphabet/measure/grid.py [--region x0 y0 x1 y1]
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/10025454-de-la-lorraine-lastique/preview.jpg"


def load():
    a = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float64) / 255.0
    return a @ np.array([0.2126, 0.7152, 0.0722])


def peak(A, cx, cy, R):
    """Sub-pixel peak of A near (cx, cy) (array centre-relative), searched within R."""
    H, W = A.shape
    oy, ox = H // 2, W // 2
    best = None
    for dy in range(cy - R, cy + R + 1):
        for dx in range(cx - R, cx + R + 1):
            v = A[oy + dy, ox + dx]
            if best is None or v > best[0]:
                best = (v, dx, dy)
    _, bx, by = best

    def para(m, c, p):
        den = m - 2 * c + p
        return 0.0 if den >= 0 else 0.5 * (m - p) / den

    c = A[oy + by, ox + bx]
    sx = para(A[oy + by, ox + bx - 1], c, A[oy + by, ox + bx + 1])
    sy = para(A[oy + by - 1, ox + bx], c, A[oy + by + 1, ox + bx])
    return bx + sx, by + sy, float(best[0])


def main():
    argv = sys.argv[1:]
    L = load()
    x0, y0, x1, y1 = (int(v) for v in argv[argv.index("--region") + 1:argv.index("--region") + 5]) if "--region" in argv else (380, 50, 940, 250)
    S = L[y0:y1, x0:x1]
    S = S - S.mean()
    F = np.fft.fft2(S, s=(2 * S.shape[0], 2 * S.shape[1]))
    A = np.fft.fftshift(np.real(np.fft.ifft2(F * np.conj(F))))
    A /= A.max()
    hx = peak(A, 9, 0, 3)
    hx2 = peak(A, 18, 0, 3)
    print("horizontal: one pitch", [round(v, 3) for v in hx], "two", [round(v, 3) for v in hx2])
    for cy in (21, 22, 23):
        for cx in range(-6, 7, 3):
            pass
    # vertical lattice vector: the strongest peak with dy in 18..26
    best = None
    for dy in range(18, 27):
        for dx in range(-9, 10):
            v = A[A.shape[0] // 2 + dy, A.shape[1] // 2 + dx]
            if best is None or v > best[0]:
                best = (v, dx, dy)
    vy = peak(A, best[1], best[2], 1)
    print("vertical: ", [round(v, 3) for v in vy])
    json.dump({"px": hx2[0] / 2, "vec": [vy[0], vy[1]], "region": [x0, y0, x1, y1]}, open(HERE / "lattice.json", "w"))


if __name__ == "__main__":
    main()
