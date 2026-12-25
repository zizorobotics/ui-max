"""Noise of renders against a reference render of the same frame (more samples): RMS difference in 8-bit levels, over
the whole frame and over a crop (the brightest bands are where path-tracing noise shows).

usage: python noise.py <reference.png> <x,y,w,h> <label:render.png> [<label:render.png> ...]
"""
import sys

import numpy as np
from PIL import Image


def load(p):
    return np.asarray(Image.open(p).convert('RGB'), dtype=np.float64)


def main():
    ref = load(sys.argv[1])
    x, y, w, h = [int(v) for v in sys.argv[2].split(',')]
    for item in sys.argv[3:]:
        label, path = item.split(':', 1)
        im = load(path)
        d = im - ref
        crop = d[y:y + h, x:x + w]
        lit = ref[y:y + h, x:x + w].max(axis=2) > 60
        print('%-14s rms all %.2f  crop %.2f  lit part of crop %.2f' % (label, np.sqrt((d ** 2).mean()), np.sqrt((crop ** 2).mean()), np.sqrt((crop[lit] ** 2).mean())))


if __name__ == '__main__':
    main()
