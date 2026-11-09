"""Motion of the tilt field, ours against the gif (both 100 frames): the mean |tilt step| per frame, the time spectrum
(harmonics per loop) and the per-pixel frame difference.

python motioncmp.py   (run from this folder)
"""
import os
import numpy as np
from PIL import Image
from tilt import tilt_map

HERE = os.path.dirname(os.path.abspath(__file__))


def series(files):
    T, D = [], []
    prev = None
    for f in files:
        a = 1 - np.asarray(Image.open(f).convert('L')).astype(np.float64) / 255
        T.append(tilt_map(a)[0])
        if prev is not None:
            D.append(float(np.abs(a - prev).mean()))
        prev = a
    return np.array(T), D


def main():
    g = [os.path.join(HERE, 'gif', '%03d.png' % k) for k in range(100)]
    o = [os.path.join(HERE, '..', 'renders', 'frame_%03d.png' % k) for k in range(100)]
    for name, files in (('gif ', g), ('ours', o)):
        T, D = series(files)
        step = np.abs(np.diff(T, axis=0))
        step = np.minimum(step, 180 - step)
        S = np.abs(np.fft.rfft(T - T.mean(axis=0), axis=0)) ** 2
        spec = S.mean(axis=(1, 2))
        print(name, 'tilt step median', round(float(np.median(step)), 2), 'mean', round(float(step.mean()), 2),
              '| pixel diff per frame mean', round(float(np.mean(D)), 4),
              '| harmonics 1..5', [round(float(spec[i] / spec[1:].max()), 3) for i in range(1, 6)])


if __name__ == '__main__':
    main()
