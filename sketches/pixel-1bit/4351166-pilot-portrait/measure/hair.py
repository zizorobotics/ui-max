"""Find the hair's dot screen in the pilot's cells and write measure/structure.json.

The hair is not a checker: odd rows are solid white and even rows alternate, the phase flipping every second even row,
so the black dots sit on a staggered lattice, y % 2 == 0 && (x + y / 2) % 2 == 1 (a 75 % tone). The screened region H
is every cell covered by a 4-row x 2-column window whose 8 cells all match that screen (a solid white or black window
never matches). The structure, in drawing order:
  1. the frame: a rounded border 3 cells thick, one quarter as runs, mirrored about column 69.5 and row 62.5
  2. the hair's silhouette H as solid white runs
  3. the screen's black dots as one where rule (color paper) over H's bounding box
Everything else (the face, the band, the suit, the stars, the frame's two cuts) is left to the breaks (transcribe.py).
usage: python hair.py <piece folder> [--min-area 6]
"""
import argparse
import json
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi

from transcribe import runs_dict

DOTS = 'y % 2 == 0 && (x + y / 2) % 2 == 1'


def screen(ny, nx):
    y, x = np.mgrid[0:ny, 0:nx]
    black = (y % 2 == 0) & (((x + y // 2) % 2) == 1)
    return (~black).astype(np.uint8)      # 1 = white


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('piece')
    ap.add_argument('--min-area', type=int, default=6, help='drop screened pieces smaller than this many cells')
    a = ap.parse_args()
    M = Path(a.piece).resolve() / 'measure'
    art = np.load(M / 'art.npy')
    ny, nx = art.shape
    S = screen(ny, nx)
    match = (art == S)
    # windows of 4 rows x 2 columns that match everywhere
    win = np.zeros_like(match)
    for j in range(ny - 3):
        for i in range(nx - 1):
            if match[j:j + 4, i:i + 2].all():
                win[j, i] = True
    H = np.zeros_like(match)
    for dj in range(4):
        for di in range(2):
            H[dj:, di:] |= win[:ny - dj, :nx - di]
    lab, n = ndi.label(H)
    sizes = ndi.sum(H, lab, range(1, n + 1))
    keep = np.isin(lab, [k + 1 for k, s in enumerate(sizes) if s >= a.min_area])
    H = keep
    ys, xs = np.nonzero(H)
    bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]
    frame = {
        'runs': {'5': [[15, 69]], '6': [[14, 69]], '7': [[13, 69]], '8': [[12, 16]], '9': [[12, 15]], '10-62': [[12, 14]]},
        'mirror': 69.5, 'mirrorY': 62.5,
        'note': 'the frame: a rounded border 3 cells thick, one quarter mirrored about column 69.5 and row 62.5',
    }
    structure = [
        frame,
        {'runs': runs_dict(H), 'note': 'the hair: its silhouette, solid (the cells the dot screen covers)'},
        {'rect': bbox, 'where': DOTS, 'color': 'paper',
         'note': 'the hair\'s one grey: a 75 % dot screen, black dots on a staggered lattice (odd rows solid, even rows every other cell, the phase flipping every 4 rows)'},
    ]
    (M / 'structure.json').write_text(json.dumps(structure, indent=1) + '\n', encoding='utf-8')
    hair_white = int((H & (art == 1)).sum())
    out = {'screened_cells': int(H.sum()), 'pieces': int(n), 'kept_pieces': int(ndi.label(H)[1]), 'bbox': bbox,
           'white_in_hair': hair_white, 'white_cells': int((art == 1).sum()),
           'hair_runs': sum(len(v) for v in runs_dict(H).values()),
           'plain_runs_of_hair_white': sum(len(v) for v in runs_dict(H & (art == 1)).values())}
    print(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
