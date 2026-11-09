"""Measures arena-14871647 (the Bayer torus) on the gif's own frames.

Extracts the 54 frames into ref/, lists the colours (each in-between grey as its share of the paper), finds the art grid
the small render was enlarged on (pitch and origin per axis, by a Fourier fold of where neighbouring pixels differ),
reads every cell as ink or paper at its centre (cells.npy: frames x rows x cols, 1 = ink), and finds which of the
8 x 8 Bayer screen's 8 symmetries and 64 offsets the cells follow (lit where the threshold is under the local tone).

  python sketches/dither-1bit/14871647-bayer-torus/measure.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageSequence

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
GIF = ROOT / "collection" / "arena" / "1-bit-animations" / "14871647-mwrc-dither-gif" / "original.gif"
REF = HERE / "ref"
REF.mkdir(exist_ok=True)

im = Image.open(GIF)
frames, durs = [], []
for k, f in enumerate(ImageSequence.Iterator(im)):
    rgb = f.convert("RGB")
    durs.append(f.info.get("duration"))
    rgb.save(REF / ("f%02d.png" % k))
    frames.append(np.asarray(rgb, dtype=np.float64) / 255.0)
A = np.stack(frames)
T, H, W, _ = A.shape
print("frames", T, "size", W, H, "durations", sorted(set(durs)))

q = (A * 255 + 0.5).astype(np.uint8).reshape(-1, 3)
cols, counts = np.unique(q, axis=0, return_counts=True)
order = np.argsort(-counts)
paper = cols[order[0]].astype(float)
print("colours (share, value as a share of the paper):")
for i in order[:12]:
    c = cols[i]
    print("  #%02x%02x%02x  %.4f  %.3f" % (c[0], c[1], c[2], counts[i] / counts.sum(), c.astype(float).mean() / paper.mean()))

g = A.mean(-1)
g = g / g.max()


def fold(d):
    """the pitch and origin of a comb of boundaries: d[k] is the change between pixel k-1 and k (boundary at k)"""
    xs = np.arange(len(d), dtype=np.float64)
    best = None
    for p in np.arange(7.0, 8.6, 0.0005):
        z = (d * np.exp(2j * np.pi * xs / p)).sum() / d.sum()
        if best is None or abs(z) > best[0]:
            best = (abs(z), p, (np.angle(z) / (2 * np.pi) * p) % p)
    return best


dx = np.zeros(W)
dx[1:] = np.abs(np.diff(g, axis=2)).mean(axis=(0, 1))
dy = np.zeros(H)
dy[1:] = np.abs(np.diff(g, axis=1)).mean(axis=(0, 2))
rx, px, ox = fold(dx)
ry, py, oy = fold(dy)
print("grid x: pitch %.4f origin %.3f (concentration %.3f) -> %.2f cells" % (px, ox, rx, (W - ox) / px))
print("grid y: pitch %.4f origin %.3f (concentration %.3f) -> %.2f cells" % (py, oy, ry, (H - oy) / py))
# shift the origin to the first boundary at or below 0 (cell 0 starts there)
ox0 = ox - np.ceil(ox / px) * px
oy0 = oy - np.ceil(oy / py) * py
nx = int(np.floor((W - ox0) / px + 1e-6))
ny = int(np.floor((H - oy0) / py + 1e-6))
cx = np.floor(ox0 + (np.arange(nx) + 0.5) * px).astype(int)
cy = np.floor(oy0 + (np.arange(ny) + 0.5) * py).astype(int)
cx = cx[(cx >= 0) & (cx < W)]
cy = cy[(cy >= 0) & (cy < H)]
print("cells", len(cx), "x", len(cy), "first centres", cx[:3], cy[:3], "last", cx[-2:], cy[-2:])

cells = (g[:, cy][:, :, cx] < 0.5).astype(np.uint8)
np.save(HERE / "cells.npy", cells)
ink = cells.mean(axis=(1, 2))
print("ink share per frame: min %.3f max %.3f; frames 0, 7, 14, 27: %s" % (ink.min(), ink.max(), np.round(ink[[0, 7, 14, 27]], 3)))
# a cell's value against its centre pixel's neighbours: how flat the cells are inside
inner = []
for dd in (-2, -1, 1, 2):
    inner.append((np.abs(g[:, cy][:, :, np.clip(cx + dd, 0, W - 1)] - g[:, cy][:, :, cx]) > 0.1).mean())
print("cell centres differing from a pixel 1-2 px aside: %s" % np.round(inner, 4))


def bayer8():
    b = np.array([[0, 2], [3, 1]])
    m = b
    for _ in range(2):
        m = np.block([[4 * m + b[0, 0], 4 * m + b[0, 1]], [4 * m + b[1, 0], 4 * m + b[1, 1]]])
    return m


B = bayer8()
syms = {"id": B, "T": B.T, "fx": B[:, ::-1], "fy": B[::-1, :], "r180": B[::-1, ::-1], "Tfx": B.T[:, ::-1], "Tfy": B.T[::-1, :], "Tr180": B.T[::-1, ::-1]}
# local tone: the ink share over a 8 x 8 window (box mean), used as the tone each cell's threshold is set against
from numpy.lib.stride_tricks import sliding_window_view as swv
pad = np.pad(cells.astype(np.float64), ((0, 0), (4, 3), (4, 3)), mode="edge")
tone = swv(pad, (8, 8), axis=(1, 2)).mean(axis=(-1, -2))
lit = 1 - cells  # paper = lit
lt = 1 - tone
ny_, nx_ = cells.shape[1:]
res = []
for name, M in syms.items():
    for oy_ in range(8):
        for ox_ in range(8):
            thr = (np.roll(np.roll(M, -oy_, 0), -ox_, 1) + 0.5) / 64.0
            th = np.tile(thr, (ny_ // 8 + 1, nx_ // 8 + 1))[:ny_, :nx_]
            pred = (th[None] < lt).astype(np.uint8)
            mask = (lt > 0.03) & (lt < 0.97)
            agree = (pred == lit)[mask].mean()
            res.append((agree, name, ox_, oy_))
res.sort(reverse=True)
print("bayer fits (agreement in mixed areas, symmetry, offset x, y):")
for r in res[:6]:
    print("  %.4f %s %d %d" % r)
json.dump({"pitch": [px, py], "origin": [ox0, oy0], "cells": [len(cx), len(cy)], "centres_x": cx.tolist(), "centres_y": cy.tolist(),
           "bayer": {"sym": res[0][1], "offset": [res[0][2], res[0][3]], "agree": res[0][0]}},
          open(HERE / "grid.json", "w"), indent=1)
print("-> ref/, cells.npy, grid.json")
