"""The captured frame against the reference: mean absolute luma error overall and on edges, mean luma, the share of
pixels that differ by more than 0.25, and the same per 8 x 8 block of the picture (the worst blocks), so a region score
can be read against what the eye sees.

usage: python frame_check.py [frame.png]
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
ROOT = PIECE.parents[2]
REF = ROOT / 'collection/arena/1-bit-pixel-art/4351174-by-hermippe-pixelart/original.jpg'


def main():
    frame = Path(sys.argv[1]) if len(sys.argv) > 1 else PIECE / 'renders' / 'frame_000.png'
    L = np.asarray(Image.open(REF).convert('L')).astype(np.float64) / 255.0
    O = np.asarray(Image.open(frame).convert('L')).astype(np.float64) / 255.0
    d = np.abs(O - L)
    b = L >= 0.5
    edge = np.zeros_like(b)
    edge[:, 1:] |= b[:, 1:] != b[:, :-1]
    edge[1:, :] |= b[1:, :] != b[:-1, :]
    H, W = L.shape
    bh, bw = H // 8, W // 8
    blocks = d[:bh * 8, :bw * 8].reshape(8, bh, 8, bw).mean(axis=(1, 3))
    mean_blocks_ref = L[:bh * 8, :bw * 8].reshape(8, bh, 8, bw).mean(axis=(1, 3))
    mean_blocks_ours = O[:bh * 8, :bw * 8].reshape(8, bh, 8, bw).mean(axis=(1, 3))
    worst = np.dstack(np.unravel_index(np.argsort(-blocks.ravel())[:5], blocks.shape))[0]
    out = {'frame': frame.name, 'mae': round(float(d.mean()), 5), 'mae_edges': round(float(d[edge].mean()), 4),
           'mean_ours': round(float(O.mean()), 4), 'mean_ref': round(float(L.mean()), 4),
           'share_off_0.25': round(float((d > 0.25).mean()), 5),
           'block_mean_diff_max': round(float(np.abs(mean_blocks_ours - mean_blocks_ref).max()), 4),
           'worst_blocks_rc_mae': [[int(r), int(c), round(float(blocks[r, c]), 4)] for r, c in worst]}
    print(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
