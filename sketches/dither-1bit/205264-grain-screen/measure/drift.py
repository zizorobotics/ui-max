"""How arena-205264's frames differ: the complex screen signal z_t (ink times a straight screen, low-passed); between
frames, the global phase step and the coherence; per frame, the local phase step's spread (a uniform slide of the
lines, or a field that changes in place?).

python sketches/dither-1bit/205264-grain-screen/measure/drift.py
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
    x = np.arange(500)[None, :]
    return lowpass((ink - ink.mean()) * np.exp(-2j * np.pi * x / P), 2.0)


def main():
    zs = [zsig(k) for k in range(14)]
    for t in range(14):
        a, b = zs[t], zs[(t + 1) % 14]
        c = b * np.conj(a)
        coh = abs(c.mean()) / np.mean(np.abs(a) * np.abs(b))
        ang = np.angle(c.mean())
        # local step after removing the global one, where both signals are strong
        loc = np.angle(c * np.exp(-1j * ang))
        w = (np.abs(a) > np.median(np.abs(a))) & (np.abs(b) > np.median(np.abs(b)))
        print('frame', t, '->', (t + 1) % 14, 'global step (px)', round(float(ang / (2 * np.pi) * P), 3),
              'coherence', round(float(coh), 3), 'local spread (px, strong areas)', round(float(loc[w].std() / (2 * np.pi) * P), 3))
    # coherence of every frame with frame 0 (is there a cycle?)
    print('coherence with frame 0:', [round(float(abs((zs[k] * np.conj(zs[0])).mean()) / np.mean(np.abs(zs[k]) * np.abs(zs[0]))), 3) for k in range(14)])
    print('global offset vs frame 0 (px):', [round(float(np.angle((zs[k] * np.conj(zs[0])).mean()) / (2 * np.pi) * P), 3) for k in range(14)])


if __name__ == '__main__':
    main()
