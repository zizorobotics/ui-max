"""Does arena-205264's push field translate between frames? Coherence of the screen signal z_{t+1} against z_t moved by
(dx, dy), over a window of shifts; a drifting field shows one clear best shift with a coherence near 1.

python sketches/dither-1bit/205264-grain-screen/measure/motion.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
P = 3.03


def load(k):
    return 1.0 - np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64) / 255.0


def lowpass(z, r):
    F = np.fft.fft2(z)
    fy = np.fft.fftfreq(500)[:, None]
    fx = np.fft.fftfreq(500)[None, :]
    g = np.exp(-(fx ** 2 + fy ** 2) * (2 * np.pi * r) ** 2 / 2)
    return np.fft.ifft2(F * g)


def zsig(k):
    ink = load(k)
    return lowpass(ink - ink.mean(), 0.0)  # the raw ink; the carrier is handled by the shift


def main():
    inks = [load(k) - load(k).mean() for k in range(14)]
    W = 12
    for t in range(13):
        a = inks[t]
        b = inks[t + 1]
        best = []
        for dy in range(-W, W + 1):
            for dx in range(-W, W + 1):
                a2 = a[W + dy:500 - W + dy, W + dx:500 - W + dx]
                b2 = b[W:500 - W, W:500 - W]
                c = float((a2 * b2).mean() / (a2.std() * b2.std()))
                best.append((c, dx, dy))
        best.sort(reverse=True)
        print('frame', t, '->', t + 1, 'top shifts (corr, dx, dy):', [(round(c, 3), dx, dy) for c, dx, dy in best[:4]])


if __name__ == '__main__':
    main()
