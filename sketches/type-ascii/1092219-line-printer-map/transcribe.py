"""Read the character grid of arena-1092219 (a line-printer map: '.', '0', 'X', '#' in 44 columns x 50 rows) as text.

    python sketches/type-ascii/1092219-line-printer-map/transcribe.py [--clusters] [--json <out.json>]

Rows: each row's baseline from its first-column dot (the paper feed is uneven: 9.0-11.1 px between rows). Columns:
a 6.837 px pitch, each row's phase fitted to its own ink profile (the sheet is scanned a hair askew). Each cell's ink
(above the book print's own texture) is sampled on a half-pixel lattice and the 2200 cells are clustered (k-means);
--clusters prints every cluster's mean as a small picture and its count, so the clusters are named by eye once (NAMES
below); then the grid is printed as text. --json writes { pitch, rows: [{ y (baseline), x0 (first char centre), text }] }.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
REF = ROOT / "collection/arena/design-data-visualization-infographics/1092219-unknown-29-jpeg/original.jpg"
PITCH = 6.682                    # 45 dots from x 19.89 to 313.89 in the first row
COLS = 45
K = 6
NAMES = "0.#X00"                 # cluster -> character, named by eye from --clusters (three 0s: the strike jitters)


def load():
    g = np.asarray(Image.open(REF).convert("L"), np.float64) / 255
    return np.clip((0.86 - g) / (0.86 - 0.35), 0, 1)        # the sheet's texture stays under 0.86


def rows(ink):
    """baselines from the first-column dots: blobs of 3-12 px in x 17-26 below the legend"""
    sub = ink[84:640, 17:26]
    lab, n = ndi.label(sub > 0.35)
    out = []
    for k, sl in enumerate(ndi.find_objects(lab), start=1):
        m = lab[sl] == k
        if 3 <= m.sum() <= 14 and m.shape[0] <= 5 and m.shape[1] <= 5:
            w = np.where(m, sub[sl], 0)
            ys = np.arange(sl[0].start, sl[0].stop)[:, None] + 0.5
            out.append(84 + (w * ys).sum() / w.sum() + 1.65)  # a dot's centre sits 1.65 px above the baseline
    return sorted(out)


def sample_grid(ink, xs, ys):
    """bilinear ink at pixel coordinates (centres at +0.5), on the outer product of xs and ys"""
    X, Y = np.meshgrid(xs - 0.5, ys - 0.5)
    return ndi.map_coordinates(ink, [Y, X], order=1, mode="nearest")


def cell(ink, xc, yb):
    """the cell's ink on a 0.5 px lattice: 14 wide (xc +-3.5) x 18 tall (yb - 8.5 .. yb + 0.5)"""
    return sample_grid(ink, xc - 3.25 + 0.5 * np.arange(14), yb - 8.25 + 0.5 * np.arange(18))


def phases(ink, base):
    """each row's first char centre from its dots (small blobs on the baseline: every row has some; X rows give no
    clear centre of their own), then one straight line through them against y: the sheet's skew"""
    lab, n = ndi.label(ink > 0.35)
    dots = []
    for k, sl in enumerate(ndi.find_objects(lab), start=1):
        m = lab[sl] == k
        if 3 <= m.sum() <= 14 and m.shape[0] <= 5 and m.shape[1] <= 5:
            w = np.where(m, ink[sl], 0)
            ys, xs = np.mgrid[sl[0], sl[1]]
            dots.append(((w * (xs + 0.5)).sum() / w.sum(), (w * (ys + 0.5)).sum() / w.sum()))
    dots = np.array(dots)
    ys, ph = [], []
    for yb in base:
        d = dots[np.abs(dots[:, 1] + 1.65 - yb) < 1.5]
        if len(d) < 4:
            continue
        a = 2 * np.pi * (d[:, 0] - 20.0) / PITCH                # circular mean of the dots' phase within a pitch
        ph.append(20.0 + PITCH * (np.angle(np.exp(1j * a).mean()) / (2 * np.pi)))
        ys.append(yb)
    b, a = np.polyfit(ys, ph, 1)
    return [a + b * yb for yb in base]


def kmeans(V, k, iters=40, seed=1):
    rng = np.random.default_rng(seed)
    C = [V[rng.integers(len(V))]]
    for _ in range(1, k):                                    # k-means++ seeding
        d = np.min([((V - c) ** 2).sum(1) for c in C], axis=0)
        C.append(V[rng.choice(len(V), p=d / d.sum())])
    C = np.array(C)
    for _ in range(iters):
        lab = np.argmin(((V[:, None, :] - C[None]) ** 2).sum(2), 1)
        C = np.array([V[lab == j].mean(0) if (lab == j).any() else C[j] for j in range(k)])
    return lab, C


def main(argv):
    ink = load()
    base = rows(ink)
    cells, where = [], []
    for r, (yb, x0) in enumerate(zip(base, phases(ink, base))):
        where.append((yb, x0))
        for k in range(COLS):
            cells.append(cell(ink, x0 + PITCH * k, yb).ravel())
    V = np.array(cells)
    lab, C = kmeans(V, K)
    if "--clusters" in argv or NAMES is None:
        print(f"{len(base)} rows; first {base[0]:.2f}, last {base[-1]:.2f}")
        for j in range(K):
            img = C[j].reshape(18, 14)
            print(f"cluster {j}: {int((lab == j).sum())} cells, ink {img.sum():.1f}")
            for row in img[::2]:
                print("   " + "".join(" .:-=+*#%@"[min(9, int(v * 10))] for v in row[::1]))
        if NAMES is None:
            return
    # each strike's own offset: the cell's ink centroid against the mean centroid of its character (px, +-1.2 at most)
    chars = np.array([NAMES[j] for j in lab])
    yy, xx = np.mgrid[0:18, 0:14] * 0.5
    W = V.reshape(-1, 18, 14) + 1e-9
    cx = (W * xx).sum((1, 2)) / W.sum((1, 2))
    cy = (W * yy).sum((1, 2)) / W.sum((1, 2))
    # the ink centroid in the reference's px (a lattice sample k sits at xc - 3.25 + k / 2, yb - 8.25 + k / 2)
    ax = np.concatenate([x0 + PITCH * np.arange(COLS) for _, x0 in where]) - 3.25 + cx
    ay = np.repeat([yb for yb, _ in where], COLS) - 8.25 + cy
    for ch in set(NAMES):
        m = chars == ch
        cx[m] -= np.median(cx[m])
        cy[m] -= np.median(cy[m])
    cx, cy = np.clip(cx, -1.2, 1.2), np.clip(cy, -1.2, 1.2)
    grid = []
    for r, (yb, x0) in enumerate(where):
        s = slice(r * COLS, (r + 1) * COLS)
        text = "".join(chars[s])
        grid.append({"y": round(float(yb), 2), "x0": round(float(x0), 2), "text": text,
                     "dx": [round(float(v), 2) for v in cx[s]], "dy": [round(float(v), 2) for v in cy[s]],
                     "ax": [round(float(v), 2) for v in ax[s]], "ay": [round(float(v), 2) for v in ay[s]]})
        print(f"{yb:7.2f} {x0:6.2f} |{text}|")
    if "--json" in argv:
        out = Path(argv[argv.index("--json") + 1])
        out = out if out.is_absolute() else ROOT / out
        out.write_text(json.dumps({"pitch": PITCH, "rows": grid}, indent=1) + "\n", encoding="utf-8")
        print("wrote", out)


if __name__ == "__main__":
    main(sys.argv[1:])
