"""Is arena-205264 a line-screen halftone of a picture? The local ink share (gaussian over a few periods) per frame, and
the local push (the screen signal's phase) as images, for frames 0, 5 and 10.

python sketches/dither-1bit/205264-grain-screen/measure/tone.py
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


def main():
    tiles = []
    for k in (0, 5, 10):
        ink = load(k)
        tone = lowpass(ink, 4.0).real
        print('frame', k, 'local ink share p5 / p50 / p95', [round(float(np.percentile(tone, q)), 3) for q in (5, 50, 95)])
        t = np.clip((tone - 0.3) / 0.6, 0, 1)
        tiles.append(1 - t)
    row = np.concatenate([np.pad(t, ((0, 0), (0, 6)), constant_values=1.0) for t in tiles], axis=1)
    Image.fromarray((row * 255).astype(np.uint8)).resize((row.shape[1] // 2, 250)).save(os.path.join(HERE, 'tone.png'))


if __name__ == '__main__':
    main()
