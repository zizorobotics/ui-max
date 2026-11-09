"""The three letters still stretching in arena-10025454's frame (the alphabet is elastic: each letter's dash lattice
scales on its own). A is squeezed across and stretched down; B and C are blown up so far that only a few dashes of
each fall inside its cell.

  A: column and row profiles of its cell give its own pitch and origin; its tones are read on that lattice.
  B, C: every bright dash is a blob; its centre (the dash's middle) is listed, then fitted to a lattice per letter.

    python sketches/type-ascii/10025454-dash-alphabet/measure/abc.py
Writes measure/abc.json.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent.parent
REF = ROOT / "collection/arena/ascii-ps00gkj7h6g/10025454-de-la-lorraine-lastique/preview.jpg"
L = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float64) @ np.array([0.2126, 0.7152, 0.0722]) / 255.0
LEAN = 5.2


def peaks(p, lo):
    out = []
    for i in range(1, len(p) - 1):
        if p[i] >= p[i - 1] and p[i] > p[i + 1] and p[i] > lo:
            den = p[i - 1] - 2 * p[i] + p[i + 1]
            out.append(i + (0.5 * (p[i - 1] - p[i + 1]) / den if den < 0 else 0.0))
    return np.array(out)


def lattice(pk):
    """Fit x = a + b * index to peaks that may skip none: the index by rounding with the median spacing."""
    d = np.median(np.diff(pk))
    idx = np.round((pk - pk[0]) / d)
    A = np.vstack([np.ones_like(idx), idx]).T
    (a, b), *_ = np.linalg.lstsq(A, pk, rcond=None)
    return float(a), float(b), idx.astype(int)


out = {}
# --- A: its own lattice inside x 12..100, y 42..256
xa0, xa1, ya0, ya1 = 12, 100, 42, 256
colp = ndi.gaussian_filter1d(L[ya0:ya1, xa0:xa1].mean(0), 0.8)
pk = peaks(colp, 0.08) + xa0
a, b, idx = lattice(pk)
print(f"A columns: {len(pk)} peaks {np.round(pk, 1).tolist()} -> x0 {a:.2f}, pitch {b:.3f}")
rowp = ndi.gaussian_filter1d(L[ya0:ya1, xa0:xa1].mean(1), 0.8)
# rows: the dark gaps between dash rows are minima; take the bright plateaus' centres as maxima of a smoothed profile
rowp2 = ndi.gaussian_filter1d(L[ya0:ya1, xa0:xa1].mean(1), 3.0)
rk = peaks(rowp2, 0.05) + ya0
ra, rb, ridx = lattice(rk)
print(f"A rows: {len(rk)} peaks {np.round(rk, 1).tolist()} -> y0 {ra:.2f}, pitch {rb:.3f}")
ncol, nrow = idx.max() + 1, ridx.max() + 1
# the column profile above misses the dim columns; the A's full row (its crossbar, y 160-171) shows all eleven dashes:
# peaks at 25.0, 31.0, 37.0, 43.0, 49.3, 55.3, 61.2, 67.2, 73.2, 79.3, 85.3 (profile.py cols 160 171)
a, b, ncol = 25.0, 6.03, 11
ra, rb = 56.6, 27.6
print(f"A lattice used: x0 {a}, pitch {b}, {ncol} columns; y0 {ra}, pitch {rb}, {nrow} rows")
tones = []
for k in range(nrow):
    yc = ra + k * rb
    line = []
    for j in range(ncol):
        xc = a + j * b
        vals = []
        for y in yc + np.linspace(-0.3, 0.3, 9) * min(rb, 22):
            xs = xc + (yc - y) * (LEAN / 19.5) + np.linspace(-1.0, 1.0, 5)
            vals.extend(ndi.map_coordinates(L, [np.full_like(xs, y), xs], order=1))
        line.append(round(float(np.mean(vals)), 3))
    tones.append(line)
for line in tones:
    print("   " + "".join("0123456789"[min(9, int(t * 10))] for t in line))
out["A"] = {"origin": [a, ra], "pitch": [b, rb], "tones": tones}

# --- B and C: bright blobs (dash bodies) in x 120..365
xb0, xb1 = 118, 366
sub = L[42:256, xb0:xb1]
lab, n = ndi.label(sub > 0.45)
cents = ndi.center_of_mass(sub, lab, range(1, n + 1))
sizes = ndi.sum(sub > 0.45, lab, range(1, n + 1))
dashes = sorted([(float(cx + xb0), float(cy + 42), int(s)) for (cy, cx), s in zip(cents, sizes) if s >= 20], key=lambda d: (d[0], d[1]))
for d in dashes:
    print(f"   dash at ({d[0]:.1f}, {d[1]:.1f}) area {d[2]}")
out["BC"] = dashes
json.dump(out, open(HERE / "abc.json", "w"), indent=1)
