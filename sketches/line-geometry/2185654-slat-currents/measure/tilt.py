"""The tilt field of arena-2185654: the ink's local orientation (structure tensor, sigma 3 px) sampled at every slat's
centre, per frame (20 x 50 cells x 100 frames) -> tilt.npy; maps of four frames as an image; how the field moves.

python sketches/line-geometry/2185654-slat-currents/measure/tilt.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
X0, Y0, W, H, NC, NR = 20.5, 25.5, 22.95, 8.98, 20, 50


def load(k):
    return 1.0 - np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64) / 255.0


def blur(a, r):
    F = np.fft.fft2(a)
    fy = np.fft.fftfreq(a.shape[0])[:, None]
    fx = np.fft.fftfreq(a.shape[1])[None, :]
    return np.fft.ifft2(F * np.exp(-(fx ** 2 + fy ** 2) * (2 * np.pi * r) ** 2 / 2)).real


def tilt_map(ink):
    gy, gx = np.gradient(ink)
    jxx, jyy, jxy = blur(gx * gx, 3), blur(gy * gy, 3), blur(gx * gy, 3)
    # orientation of the lines: the gradient's dominant direction turned by 90 deg
    th = 0.5 * np.arctan2(2 * jxy, jxx - jyy)  # gradient direction
    line = np.degrees(th) + 90.0
    line = (line + 90.0) % 180.0 - 90.0     # -90..90, 0 = level (gradient vertical)
    coh = np.sqrt((jxx - jyy) ** 2 + 4 * jxy ** 2) / (jxx + jyy + 1e-9)
    cx = (X0 + W * (np.arange(NC) + 0.5)).astype(int)
    cy = (Y0 + H * (np.arange(NR) + 0.5)).astype(int)
    return line[np.ix_(cy, cx)], coh[np.ix_(cy, cx)]


def main():
    T = np.zeros((100, NR, NC))
    C = np.zeros((100, NR, NC))
    for k in range(100):
        T[k], C[k] = tilt_map(load(k))
    np.save(os.path.join(HERE, 'tilt.npy'), T)
    print('tilt deg: p5 / p50 / p95', [round(float(np.percentile(T, q)), 1) for q in (5, 50, 95)], ' |tilt| > 45:', round(float((np.abs(T) > 45).mean()), 3))
    # image: four frames' maps side by side, each cell 8 x 4 px, grey = tilt (-60..60)
    tiles = []
    for k in (0, 25, 50, 75):
        g = np.clip(128 + T[k] / 60 * 127, 0, 255)
        tiles.append(np.kron(g, np.ones((4, 8))))
    row = np.concatenate([np.pad(t, ((0, 0), (0, 6)), constant_values=0) for t in tiles], axis=1)
    Image.fromarray(row.astype(np.uint8)).save(os.path.join(HERE, 'tilt_maps.png'))
    # loop check: frame 99 -> 0 against neighbours
    d = [float(np.abs(T[(k + 1) % 100] - T[k]).mean()) for k in range(100)]
    print('mean |tilt step| per frame: median', round(float(np.median(d)), 2), ' 99 -> 0:', round(d[99], 2))
    # how the field moves: best cell shift of T[k + 5] against T[k] (in cells), averaged
    for lag in (1, 5, 10):
        best = {}
        for k in range(0, 100 - lag, 5):
            a, b = T[k], T[k + lag]
            res = []
            for dr in range(-6, 7):
                for dc in range(-4, 5):
                    a2 = a[max(0, -dr):NR - max(0, dr), max(0, -dc):NC - max(0, dc)]
                    b2 = b[max(0, dr):NR - max(0, -dr), max(0, dc):NC - max(0, -dc)]
                    res.append((float(np.abs(a2 - b2).mean()), dc, dr))
            res.sort()
            key = res[0][1:]
            best[key] = best.get(key, 0) + 1
        print('lag', lag, 'frames: best (dcol, drow) votes', sorted(best.items(), key=lambda kv: -kv[1])[:4])
    # per-cell time series: dominant period by FFT over the 100 frames
    S = np.abs(np.fft.rfft(T - T.mean(axis=0), axis=0)) ** 2
    spec = S.mean(axis=(1, 2))
    print('time spectrum (cycles per 100 frames) top:', [(int(i), round(float(spec[i] / spec[1:].max()), 3)) for i in np.argsort(spec[1:])[::-1][:6] + 1])


if __name__ == '__main__':
    main()
