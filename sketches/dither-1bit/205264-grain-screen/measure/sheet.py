"""Side-by-side crops of consecutive gif frames (and the moire against a straight screen) to see how the warp moves.

python sketches/dither-1bit/205264-grain-screen/measure/sheet.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
P = 3.03


def load(k):
    return np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64) / 255.0


def moire(a):
    """multiply by a straight screen (cos and sin) and low-pass: the fringes are contours of the push"""
    x = np.arange(500)[None, :]
    ink = 1 - a
    c = ink * np.cos(2 * np.pi * x / P)
    s = ink * np.sin(2 * np.pi * x / P)
    k = np.ones(9) / 9
    for _ in range(2):
        c = np.apply_along_axis(lambda r: np.convolve(r, k, mode='same'), 1, c)
        s = np.apply_along_axis(lambda r: np.convolve(r, k, mode='same'), 1, s)
        c = np.apply_along_axis(lambda r: np.convolve(r, k, mode='same'), 0, c)
        s = np.apply_along_axis(lambda r: np.convolve(r, k, mode='same'), 0, s)
    return np.angle(c + 1j * s)


def main():
    # 4 frames, crop 160 x 160 at the centre, 3x
    tiles = []
    for k in (0, 1, 2, 3):
        a = load(k)[170:330, 170:330]
        tiles.append(np.kron(a, np.ones((3, 3))))
    row = np.concatenate([np.pad(t, ((0, 0), (0, 8)), constant_values=0.5) for t in tiles], axis=1)
    Image.fromarray((row * 255).astype(np.uint8)).save(os.path.join(HERE, 'seq.png'))
    # moire phase maps of frames 0..3, whole frame at half size
    ms = []
    for k in (0, 1, 2, 3):
        m = moire(load(k))
        ms.append(((m + np.pi) / (2 * np.pi))[::2, ::2])
    row = np.concatenate([np.pad(t, ((0, 0), (0, 4)), constant_values=0.0) for t in ms], axis=1)
    Image.fromarray((row * 255).astype(np.uint8)).save(os.path.join(HERE, 'moire.png'))


if __name__ == '__main__':
    main()
