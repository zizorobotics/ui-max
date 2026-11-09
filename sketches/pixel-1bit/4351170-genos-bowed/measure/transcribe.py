"""Write a piece's piece.json from three things in its measure/ folder:
  frame.json      the document without its drawing (size, background, post, display, label, source; one pixels system
                  with one sprite whose "draw" is filled here)
  structure.json  the elements that say the structure (glyphs placed with copies, rules, mirrors, rects), in order
  art.npy         the cells (uint8, 1 = white), from tools/resample.py
The drawing is the structure first, then the breaks: the cells the structure does not say, as one ink run list and one
paper run list, computed against what the structure paints in the engine's own rasterizer (raster.mjs, in node). Then
the whole document is rasterized again and compared with the cells (0 art pixels differ, or it says so).

usage: python transcribe.py <piece folder> [--plain]     --plain: no structure, every ink cell as runs
(pixel-craft-2, 2026-11-09; the runs helpers from the rug's transcribe.py)
"""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent


def runs_of_row(row):
    out, n, x = [], len(row), 0
    while x < n:
        if row[x]:
            s = x
            while x + 1 < n and row[x + 1]:
                x += 1
            out.append(s if s == x else [s, x])
        x += 1
    return out


def runs_dict(mask):
    """{ "y" | "y0-y1": runs } for a boolean mask in art pixels; identical neighbouring rows merged, empty rows left out."""
    d, rows, j = {}, [runs_of_row(mask[j]) for j in range(mask.shape[0])], 0
    while j < len(rows):
        k = j
        while k + 1 < len(rows) and rows[k + 1] == rows[j]:
            k += 1
        if rows[j]:
            d[str(j) if k == j else f'{j}-{k}'] = rows[j]
        j = k + 1
    return d


def count_runs(d):
    return sum(len(v) for v in d.values())


def luma(hexstr):
    h = hexstr.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def raster(piece):
    r = subprocess.run(['node', str(HERE / 'raster.mjs'), str(piece)], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr)
    return json.loads(r.stdout.strip().splitlines()[-1]), np.load(HERE / 'raster.npy')


def write(piece, doc):
    (piece / 'piece.json').write_text(json.dumps(doc, indent=1) + '\n', encoding='utf-8')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('piece')
    ap.add_argument('--plain', action='store_true')
    a = ap.parse_args()
    piece = Path(a.piece).resolve()
    M = piece / 'measure'
    frame = json.loads((M / 'frame.json').read_text(encoding='utf-8'))
    structure = [] if a.plain else json.loads((M / 'structure.json').read_text(encoding='utf-8'))
    name = next(iter(frame['systems']))
    sys_ = frame['systems'][name]
    art = np.load(M / 'art.npy')
    ink_val = 1 if luma(sys_.get('ink', '#000000')) >= 0.5 else 0
    art_ink = art == ink_val

    sprite = sys_['sprites'][0]
    if structure:
        sprite['draw'] = structure
        write(piece, frame)
        _, ras = raster(piece)
        ras_ink = ras == ink_val
    else:
        ras_ink = np.zeros_like(art_ink)
    add = art_ink & ~ras_ink
    remove = ~art_ink & ras_ink
    draw = list(structure)
    if add.any():
        draw.append({'runs': runs_dict(add), 'note': 'the breaks: ink the structure does not say (the figure, transcribed)'})
    if remove.any():
        draw.append({'runs': runs_dict(remove), 'color': 'paper', 'note': 'the breaks: where the structure paints ink and the cells are ground'})
    sprite['draw'] = draw
    write(piece, frame)
    res, _ = raster(piece)
    said = int((art_ink & ras_ink).sum())
    out = {
        'ink_cells': int(art_ink.sum()), 'said_by_structure': said,
        'share_said': round(said / max(1, int(art_ink.sum())), 4),
        'break_ink_cells': int(add.sum()), 'break_paper_cells': int(remove.sum()),
        'runs': {'ink': count_runs(runs_dict(add)), 'paper': count_runs(runs_dict(remove)),
                 'plain_transcription': count_runs(runs_dict(art_ink))},
        'check': res,
    }
    print(json.dumps(out, indent=1))
    (M / 'transcribe.json').write_text(json.dumps(out, indent=1) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
