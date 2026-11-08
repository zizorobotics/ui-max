"""arena-2226792 (Kayn, Allotropie): the geometry the piece takes from the reference (the policy's side door, recorded as
"source"): where each staff line of each numbered row runs (the spires' silhouette, traced as a mask), the vertical stems
and the note dots. The pens, the rows' spacing, the ink and the print's softness are the engine's (piece.json).

python sketches/score-diagram/2226792-allotropie/trace.py [debug.png]   (run from the repo root; writes traced.json here)
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[2] / 'collection' / 'arena' / 'notations-graphic-scores' / '2226792-42ed4ada94b07a0f1aa5a3eb94e4fa807d727ca5' / 'original.jpg'

# each numbered row is one five-line staff centred on its digit (boxes.py: the digits' ink boxes, centre y)
ROWS = {
    'v': [19.84, 37.82, 55.84, 73.04, 89.93, 107.13],
    'x': [140.07, 157.01, 174.51, 191.6, 208.5, 225.47],
    'y': [258.99, 276.06, 293.49, 310.47, 327.2, 344.5],
    'z': [378.12, 395.51, 412.49, 430.04, 447.51],
}
SPACING = 2.7          # between a staff's lines (the analyzer's staves: 2.57-2.78); unused since round 2
LINES = 5
EVEN = 1.6             # the even ruling that stands for the staves at this size (round 3 on; 1.9 in round 2)
PAPER_CUT = 0.845      # luma below this (smoothed) is spire
AREA = (61, 0, 343, 458)   # x0 y0 x1 y1: right of the row labels, above the caption
# the labels inside AREA (v-group digits, t'' marks) are not spire
LABELS = [(86, 14, 96.5, 95), (58, 100, 70.5, 129), (58, 355, 71, 368)]
# the rules are drawn as rules, not traced as spire
RULES_Y = [(119.5, 128.5), (236.0, 249.5), (354.0, 367.5)]


def main():
    g = np.asarray(Image.open(SRC).convert('L'), np.float64) / 255.0
    h, w = g.shape
    gs = ndi.gaussian_filter(g, (1.6, 1.0))
    mask = gs < PAPER_CUT
    region = np.zeros_like(mask)
    x0, y0, x1, y1 = AREA
    region[y0:y1, x0:x1] = True
    for (a, b, c, d) in LABELS:
        region[int(b):int(np.ceil(d)), int(a):int(np.ceil(c))] = False
    mask &= region
    mask = ndi.binary_closing(mask, np.ones((3, 3), bool))
    mask = ndi.binary_opening(mask, np.ones((2, 2), bool))
    lab, n = ndi.label(mask)
    sizes = ndi.sum(mask, lab, range(1, n + 1))
    mask = np.isin(lab, [k + 1 for k, s in enumerate(sizes) if s >= 40])

    # staff lines: at this size the staves' lines read as one grey; they are ruled evenly (EVEN px apart) and each runs
    # where the mask is at its own height, so the rows' steps and the spires' points come from the trace
    staff = []
    ys_all = np.arange(1.0, y1, EVEN)
    for y in ys_all:
        if any(a - 0.5 <= y <= b + 0.5 for a, b in RULES_Y):
            continue
        r = int(np.clip(np.floor(y), 0, h - 1))
        row = mask[r]
        xs = np.flatnonzero(np.diff(np.concatenate([[0], row.astype(np.int8), [0]])))
        for a, b in zip(xs[::2], xs[1::2]):
            if b - a >= 2:
                staff.append([round(float(a) + 0.3, 2), round(float(b) - 0.3, 2), round(float(y), 2)])

    # stems: vertical dark ridges inside the spires (a column darker than its neighbours two px away), kept where they
    # run on for 6 px or more, one column per ridge (non-maximum across x)
    ridge = 0.5 * (np.roll(g, 2, axis=1) + np.roll(g, -2, axis=1)) - g
    ridge = ndi.gaussian_filter1d(ridge, 2.0, axis=0)
    ridge[:, :2] = 0
    ridge[:, -2:] = 0
    nms = (ridge >= np.roll(ridge, 1, axis=1)) & (ridge >= np.roll(ridge, -1, axis=1))
    on = (ridge > 0.035) & nms & ndi.binary_dilation(mask, np.ones((3, 3), bool))
    stems = []
    for x in range(w):
        col = on[:, x]
        if not col.any():
            continue
        ys = np.flatnonzero(np.diff(np.concatenate([[0], col.astype(np.int8), [0]])))
        for a, b in zip(ys[::2], ys[1::2]):
            if b - a >= 6:
                stems.append([x + 0.5, int(a), int(b), round(float(ridge[a:b, x].mean()), 3)])

    # dots: local minima darker than 0.45 inside the spires
    g6 = ndi.gaussian_filter(g, 0.6)
    lo = (g6 == ndi.minimum_filter(g6, size=3)) & (g6 < 0.5) & ndi.binary_dilation(mask, np.ones((3, 3), bool))
    dots = []
    for y, x in zip(*np.nonzero(lo)):
        if any(a - 1 <= y <= b + 1 for a, b in RULES_Y):
            continue
        # sub-pixel centre: darkness-weighted mean of the 3 x 3 patch
        ys, xs = slice(max(y - 1, 0), y + 2), slice(max(x - 1, 0), x + 2)
        wgt = np.clip(0.75 - g[ys, xs], 0, None)
        if wgt.sum() <= 0:
            continue
        yy, xx = np.mgrid[ys, xs]
        dots.append([round(float((xx * wgt).sum() / wgt.sum()) + 0.5, 2), round(float((yy * wgt).sum() / wgt.sum()) + 0.5, 2),
                     round(float(g[ys, xs].min()), 3)])

    # the ladders (t''): two rails per rule band, where a row runs darker than the rows two px away, and the rungs
    # between them where a column does
    hr = 0.5 * (np.roll(g, 2, axis=0) + np.roll(g, -2, axis=0)) - g
    hr = ndi.gaussian_filter1d(hr, 2.0, axis=1)
    ladders = []
    for a, b in RULES_Y:
        rows = list(range(int(a), int(np.ceil(b))))
        score = [float(np.mean(np.clip(hr[r], 0, None))) for r in rows]
        mid = len(rows) // 2
        top = rows[int(np.argmax(score[:mid]))]
        bot = rows[mid + int(np.argmax(score[mid:]))]
        both = (hr[top] > 0.05) & (hr[bot] > 0.05)
        both = ndi.binary_closing(both, np.ones(5, bool))
        xs = np.flatnonzero(np.diff(np.concatenate([[0], both.astype(np.int8), [0]])))
        mr = (top + bot) // 2
        rv = 0.5 * (np.roll(g[mr], 1) + np.roll(g[mr], -1)) - g[mr]
        for s, e in zip(xs[::2], xs[1::2]):
            if e - s < 6:
                continue
            rungs = [x + 0.5 for x in range(s, e) if rv[x] > 0.05 and rv[x] >= rv[max(x - 1, 0)] and rv[x] >= rv[min(x + 1, w - 1)]]
            ladders.append({'x': [float(s), float(e)], 'y': [top + 0.5, bot + 0.5], 'rungs': rungs})

    out = {'source': str(SRC.name), 'staff': staff, 'stems': stems, 'dots': dots, 'ladders': ladders,
           'mask_share': round(float(mask.mean()), 4)}
    (HERE / 'traced.json').write_text(json.dumps(out), encoding='utf-8')
    print(len(staff), 'staff segments,', len(stems), 'stems,', len(dots), 'dots;', len(ladders), 'ladders',
          [(l['x'], l['y'], len(l['rungs'])) for l in ladders], '; mask share', out['mask_share'])
    if len(sys.argv) > 1:
        dbg = np.stack([g * 255] * 3, -1).astype(np.uint8)
        dbg[mask] = (dbg[mask] * np.array([0.6, 1.0, 0.6])).astype(np.uint8)
        for x, a, b, _ in stems:
            dbg[a:b, int(x)] = [255, 0, 0]
        for x, y, _ in dots:
            dbg[int(y), int(x)] = [0, 0, 255]
        Image.fromarray(dbg).resize((w * 3, h * 3), Image.NEAREST).save(sys.argv[1])


main()
