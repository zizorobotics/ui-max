"""Frames 0, 5, 10, 15 of arena-549724 at half size side by side, and a 3x zoom of one region of frames 0 and 1.

python sketches/fourth-wall/549724-striped-knot/measure/sheet.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def load(k):
    return np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64)


def main():
    tiles = [load(k)[::2, ::2] for k in (0, 5, 10, 15)]
    row = np.concatenate([np.pad(t, ((0, 0), (0, 6)), constant_values=128) for t in tiles], axis=1)
    Image.fromarray(row.astype(np.uint8)).save(os.path.join(HERE, 'sheet.png'))
    z = [np.kron(load(k)[0:140, 0:160], np.ones((3, 3))) for k in (0, 1)]
    Image.fromarray(np.concatenate([z[0], np.full((420, 8), 128.0), z[1]], axis=1).astype(np.uint8)).save(os.path.join(HERE, 'zoom01.png'))


if __name__ == '__main__':
    main()
