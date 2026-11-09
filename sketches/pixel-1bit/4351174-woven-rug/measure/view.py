"""Pictures of the art grid for looking: crops scaled up, and the fold's breaks.

usage:
  python view.py crop X0 Y0 X1 Y1 K OUT.png        art pixels X0..X1, Y0..Y1 (inclusive), each K x K, grey grid lines every 10
  python view.py fold AXIS K OUT.png              the top half beside the bottom half flipped about AXIS; red where they differ
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent


def up(a_rgb, k, grid=True):
    big = np.repeat(np.repeat(a_rgb, k, axis=0), k, axis=1)
    if grid and k >= 4:
        big[::k * 10, :, :] = [120, 120, 120]
        big[:, ::k * 10, :] = [120, 120, 120]
    return big


def rgb(a):
    return np.repeat((a * 255).astype(np.uint8)[..., None], 3, axis=2)


def main():
    art = np.load(HERE / 'art.npy')
    mode = sys.argv[1]
    if mode == 'crop':
        x0, y0, x1, y1, k = map(int, sys.argv[2:7])
        out = sys.argv[7]
        sub = rgb(art[y0:y1 + 1, x0:x1 + 1])
        Image.fromarray(up(sub, k)).save(HERE / out)
    elif mode == 'fold':
        axis = float(sys.argv[2])
        k = int(sys.argv[3])
        out = sys.argv[4]
        ny = art.shape[0]
        top_rows = [y for y in range(ny) if 2 * axis - y > y and 2 * axis - y < ny]
        top = art[top_rows]
        bot = art[[int(2 * axis - y) for y in top_rows]]
        a = rgb(top)
        b = rgb(bot)
        diff = top != bot
        b[diff] = [255, 0, 0]
        a2 = a.copy()
        a2[diff] = [255, 160, 0]
        gap = np.full((a.shape[0], 6, 3), 128, dtype=np.uint8)
        Image.fromarray(up(np.concatenate([a2, gap, b], axis=1), k, grid=False)).save(HERE / out)


if __name__ == '__main__':
    main()
