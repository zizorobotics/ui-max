"""Write the rug's piece.json from the art grid (art.npy, 1 = white).

The document: a white background (the margin), one pixels system, one sprite at the measured scale with origin (0, 0):
the rug's ground as one paper (black) rect, then the white motifs as ink runs. Modes:
  rows   every white run of the rug, row by row (identical neighbouring rows merged into "y0-y1" keys)
  fold   the top half's runs drawn with mirrorY about the fold row (so they paint both halves), then the bottom half's
         breaks: ink runs where the fold leaves black but the rug is white, paper runs where it leaves white but the rug
         is black. Writes fold statistics.
Extra elements (structure.json, written by structure.py) are spliced in before the breaks when --structure is given:
each is an element painted after the fold, and the breaks are computed against fold + those elements.

usage: python transcribe.py rows|fold [--axis 219] [--scale S] [--blur R] [--structure] [--check]
  --check   rasterize the document's sprite exactly as the pixels system does (lib/engine/pixels.js, in node) and
            count art pixels that differ from art.npy (writes measure/raster.pgm via measure/raster.mjs)
"""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
ROOT = PIECE.parents[2]
W_DOC, H_DOC = 1080, 1200     # the reference's size: the art (395 x 439) upscaled to it


def runs_of_row(row, x_lo):
    """[x | [x0, x1]] for the 1s in a row (x offset by x_lo)."""
    out = []
    n = len(row)
    x = 0
    while x < n:
        if row[x]:
            s = x
            while x + 1 < n and row[x + 1]:
                x += 1
            out.append(s + x_lo if s == x else [s + x_lo, x + x_lo])
        x += 1
    return out


def runs_dict(mask, x_lo, y_lo):
    """{ "y" | "y0-y1": runs } for a boolean mask whose (0, 0) is art (x_lo, y_lo); empty rows left out."""
    d = {}
    rows = [runs_of_row(mask[j], x_lo) for j in range(mask.shape[0])]
    j = 0
    while j < len(rows):
        k = j
        while k + 1 < len(rows) and rows[k + 1] == rows[j]:
            k += 1
        if rows[j]:
            key = str(j + y_lo) if k == j else f'{j + y_lo}-{k + y_lo}'
            d[key] = rows[j]
        j = k + 1
    return d


def count_runs(d):
    return sum(len(v) for v in d.values())


def paint(shape, elements):
    """A python stand-in for the rasterizer, enough for runs + rect + mirrorY (used to compute the breaks)."""
    g = np.full(shape, -1, dtype=np.int8)   # -1 none, 0 black, 1 white

    def put(x, y, v):
        if 0 <= y < shape[0] and 0 <= x < shape[1]:
            g[y, x] = v

    for el in elements:
        v = 0 if el.get('color') == 'paper' else 1
        my = el.get('mirrorY')
        pts = []
        if 'rect' in el and 'where' not in el:
            x0, y0, x1, y1 = el['rect']
            pts += [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
        for key, runs in el.get('runs', {}).items():
            a, _, b = key.partition('-')
            y0, y1 = int(a), int(b or a)
            for r in runs:
                r0, r1 = (r, r) if isinstance(r, int) else r
                pts += [(x, y) for y in range(y0, y1 + 1) for x in range(r0, r1 + 1)]
        if '_mask' in el:   # structure elements carry their own painted mask (computed by structure.py)
            m = el['_mask']
            for (y, x) in zip(*np.nonzero(m >= 0)):
                put(x, y, int(m[y, x]))
            continue
        offsets = [(0, 0)] + [tuple(o) for o in el.get('copies', [])]
        for (x, y) in pts:
            for dx, dy in offsets:
                put(x + dx, y + dy, v)
                if my is not None:
                    put(x + dx, int(2 * my - (y + dy)), v)
    return g


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['rows', 'fold', 'struct'])
    ap.add_argument('--split', type=int, default=133, help='struct: first column of the repeated (right) part')
    ap.add_argument('--period', type=int, default=90, help='struct: rows per repeat of the right part')
    ap.add_argument('--r0', type=int, default=-1, help='struct: first row of the repeated block (-1: the best)')
    ap.add_argument('--copies', type=int, default=3, help='struct: copies of the block below it')
    ap.add_argument('--axis', type=float, default=219.0)
    ap.add_argument('--scale', type=float)
    ap.add_argument('--blur', type=float, default=0.0)
    ap.add_argument('--structure', action='store_true')
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--label')
    ap.add_argument('--upscale', action='store_true', help='finish with effect/pixel-upscale at the measured pitch per axis')
    ap.add_argument('--kernel', default='export', choices=['export', 'cubic', 'linear'])
    args = ap.parse_args()

    art = np.load(HERE / 'art.npy').astype(np.int8)
    ny, nx = art.shape
    fold = json.loads((HERE / 'fold.json').read_text())
    x0, y0, x1, y1 = fold['rug_box']
    res = json.loads((HERE / 'resample.json').read_text())
    scale = args.scale or round(res['redraw']['scale'], 6)

    # outside the rug box the art must be white margin (drawn by nothing: the background)
    outside = art.copy()
    outside[y0:y1 + 1, x0:x1 + 1] = 1
    if (outside == 0).any():
        print('warning: black art pixels outside the rug box:', int((outside == 0).sum()))

    ground = {'note': 'the rug: a black ground inside the white margin', 'rect': [x0, y0, x1, y1], 'color': 'paper'}
    white = art[y0:y1 + 1, x0:x1 + 1] == 1
    stats = {}
    if args.mode == 'rows':
        motifs = {'note': 'the white motifs, transcribed from the resample (measure/resample.py) row by row',
                  'runs': runs_dict(white, x0, y0)}
        draw = [ground, motifs]
        stats['runs'] = count_runs(motifs['runs'])
    elif args.mode == 'struct':
        c = args.axis
        P, xs = args.period, args.split
        inside = np.zeros_like(art, dtype=bool)
        inside[y0:y1 + 1, x0:x1 + 1] = True

        def build(r0):
            # the fold: the left part's top half, and the right part's frieze above the repeated block
            fm = np.zeros_like(art, dtype=bool)
            fm[y0:int(np.floor(c)) + 1, x0:xs] = art[y0:int(np.floor(c)) + 1, x0:xs] == 1
            fm[y0:r0, xs:x1 + 1] = art[y0:r0, xs:x1 + 1] == 1
            rm = np.zeros_like(art, dtype=bool)
            rm[r0:r0 + P, xs:x1 + 1] = art[r0:r0 + P, xs:x1 + 1] == 1
            fold_el = {'note': f'the fold: the left part\'s top half and the right part\'s top frieze, mirrorY {c} lays them on the bottom (the rug is woven symmetric top to bottom)',
                       'runs': runs_dict(fm[y0:y1 + 1, x0:x1 + 1], x0, y0), 'mirrorY': c}
            rep_el = {'note': f'the repeat: one {P}-row block of the right part (a checker pyramid, a fishbone arrow, the arches, a figure) and its copies down the rug',
                      'runs': runs_dict(rm[y0:y1 + 1, x0:x1 + 1], x0, y0), 'copies': [[0, P * k] for k in range(1, args.copies + 1)]}
            g = paint(art.shape, [ground, fold_el, rep_el])
            ink = inside & (art == 1) & (g != 1)
            pap = inside & (art == 0) & (g == 1)
            return fold_el, rep_el, ink, pap, g

        if args.r0 >= 0:
            r0 = args.r0
        else:
            best = None
            for r in range(y0, 80):
                if r + P * (args.copies + 1) - 1 > y1:
                    break
                _, _, ink, pap, _ = build(r)
                n = int(ink.sum() + pap.sum())
                if best is None or n < best[1]:
                    best = (r, n)
            r0 = best[0]
        fold_el, rep_el, ink, pap, g = build(r0)
        brk = []
        if ink.any():
            brk.append({'note': 'where the hand breaks the fold and the repeat: white', 'runs': runs_dict(ink[y0:y1 + 1, x0:x1 + 1], x0, y0)})
        if pap.any():
            brk.append({'note': 'where the hand breaks the fold and the repeat: black', 'runs': runs_dict(pap[y0:y1 + 1, x0:x1 + 1], x0, y0), 'color': 'paper'})
        draw = [ground, fold_el, rep_el] + brk
        whites = int(((art == 1) & inside).sum())
        said = int(((g == 1) & (art == 1) & inside).sum())
        stats = {'r0': r0, 'fold_runs': count_runs(fold_el['runs']), 'repeat_runs': count_runs(rep_el['runs']),
                 'break_white_px': int(ink.sum()), 'break_black_px': int(pap.sum()),
                 'break_runs': sum(count_runs(b['runs']) for b in brk), 'rug_white_px': whites,
                 'white_said_by_structure': round(said / whites, 4),
                 'drawn_white_px': int((((art == 1) & inside)).sum()) - int(ink.sum())}
    else:
        c = args.axis
        top_hi = int(np.floor(c))           # rows y0..top_hi are the top half (the axis row included)
        top = np.zeros_like(art, dtype=bool)
        top[y0:top_hi + 1, x0:x1 + 1] = art[y0:top_hi + 1, x0:x1 + 1] == 1
        half = {'note': f'the top half; mirrorY {c} folds it onto the bottom (the rug is woven symmetric top to bottom)',
                'runs': runs_dict(top[y0:top_hi + 1, x0:x1 + 1], x0, y0), 'mirrorY': c}
        draw = [ground, half]
        if args.structure:
            st = json.loads((HERE / 'structure.json').read_text())
            for el in st['elements']:
                el2 = {k: v for k, v in el.items() if not k.startswith('_')}
                draw.append(el2)
        # the breaks: what the elements so far leave different from the art, inside the rug
        sim = []
        for el in draw:
            if 'where' in el:
                m = np.load(HERE / el['_maskfile']) if '_maskfile' in el else None
                sim.append({'_mask': m})
            else:
                sim.append(el)
        if args.structure:
            st = json.loads((HERE / 'structure.json').read_text())
            sim = [ground, half] + [{'_mask': np.load(HERE / e['_maskfile'])} if '_maskfile' in e else e for e in st['elements']]
        g = paint(art.shape, sim)
        inside = np.zeros_like(art, dtype=bool)
        inside[y0:y1 + 1, x0:x1 + 1] = True
        need_ink = inside & (art == 1) & (g != 1)
        need_paper = inside & (art == 0) & (g == 1)
        brk = []
        if need_ink.any():
            brk.append({'note': 'where the weave breaks the fold: white', 'runs': runs_dict(need_ink[y0:y1 + 1, x0:x1 + 1], x0, y0)})
        if need_paper.any():
            brk.append({'note': 'where the weave breaks the fold: black', 'runs': runs_dict(need_paper[y0:y1 + 1, x0:x1 + 1], x0, y0), 'color': 'paper'})
        draw += brk
        stats = {'half_runs': count_runs(half['runs']), 'break_white_px': int(need_ink.sum()), 'break_black_px': int(need_paper.sum()),
                 'break_runs': sum(count_runs(b['runs']) for b in brk)}
        if args.structure:
            stats['structure_elements'] = len(draw) - 2 - len(brk)

    doc_path = PIECE / 'piece.json'
    old = json.loads(doc_path.read_text())
    keep = {k: old[k] for k in ('label', 'source', 'by') if k in old}
    doc = {
        'name': '4351174-woven-rug', 'width': 1080, 'height': 1200, 'fps': 1, 'loop': 0, 'seed': 1, 'pixelated': True,
        'background': [1, 1, 1],
        'systems': {'rug': {'type': 'pixels', 'ink': '#ffffff', 'paper': '#000000', 'sprites': [{
            'id': 'rug', 'scale': scale, 'origin': [0, 0],
            'note': f'{nx} x {ny} art pixels at {scale} document px each (the picture is the art upscaled to 1080 x 1200: '
                    f'1080 / 395 across, 1200 / 439 down; one scale for both, so the drift is under 0.15 px at the far edges)',
            'draw': draw}]}},
        'post': ([['pixelUpscale', {'scale': [round(W_DOC / nx, 6), round(H_DOC / ny, 6)], 'origin': [0, 0], 'kernel': args.kernel,
                                    'radius': 1, 'a': -0.5, 'space': 'display'}]] if args.upscale else [])
                + ([['blur', {'radius': args.blur}]] if args.blur > 0 else []),
        'display': {'tonemap': 'none', 'dither': 0},
        'ref': 'arena-4351174',
    }
    doc.update(keep)
    if args.upscale:
        doc['plugins'] = ['effect/pixel-upscale']
    doc['by'] = 'pixel-craft-1'
    doc.setdefault('source', [
        'reference: the art pixels transcribed from the JPEG by measure/resample.py (395 x 439 art px on a measured '
        'fractional pitch, 1080 / 395 by 1200 / 439 px, each cell read over the middle half of its span and cut at 0.5; '
        '0 doubtful cells); the fold, the repeat and the breaks are structure found in those pixels'])
    if args.label:
        doc['label'] = args.label
    doc_path.write_text(json.dumps(doc, indent=1))
    print(json.dumps({'mode': args.mode, 'scale': scale, **stats, 'bytes': doc_path.stat().st_size}, indent=1))

    if args.check:
        r = subprocess.run(['node', str(HERE / 'raster.mjs')], capture_output=True, text=True, cwd=str(ROOT))
        print(r.stdout.strip() or r.stderr.strip())


if __name__ == '__main__':
    main()
