"""Texture statistics of a frame set, to tune the push against arena-205264 without guessing:
ink share, black runs per row, run-length shares, and how much of the picture leans off vertical (structure tensor).

python sketches/dither-1bit/205264-grain-screen/measure/stats.py            (the gif's frames)
python sketches/dither-1bit/205264-grain-screen/measure/stats.py renders    (our capture)
"""
import os
import sys
import glob
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def blur(a, r):
    F = np.fft.fft2(a)
    fy = np.fft.fftfreq(a.shape[0])[:, None]
    fx = np.fft.fftfreq(a.shape[1])[None, :]
    return np.fft.ifft2(F * np.exp(-(fx ** 2 + fy ** 2) * (2 * np.pi * r) ** 2 / 2)).real


def stats(a):
    ink = 1.0 - a
    b = a < 0.5
    # runs along rows
    d = np.diff(b.astype(np.int8), axis=1)
    starts = (d == 1).sum(axis=1)
    runs_per_row = float(starts.mean())
    # run lengths
    kl, wl = [], []
    for row in b[::5]:
        x = 0
        while x < len(row):
            y = x
            while y < len(row) and row[y] == row[x]:
                y += 1
            (kl if row[x] else wl).append(y - x)
            x = y
    kl = np.array(kl)
    wl = np.array(wl)
    # orientation: structure tensor of the ink, smoothed over 6 px
    gy, gx = np.gradient(ink)
    jxx = blur(gx * gx, 6)
    jyy = blur(gy * gy, 6)
    jxy = blur(gx * gy, 6)
    ang = 0.5 * np.degrees(np.arctan2(2 * jxy, jxx - jyy))  # 0 = gradient along x = vertical lines
    coh = np.sqrt((jxx - jyy) ** 2 + 4 * jxy ** 2) / (jxx + jyy + 1e-9)
    lean = np.abs(ang)
    return {
        'ink': round(float(ink.mean()), 4),
        'black runs per row': round(runs_per_row, 1),
        'black run 1/2/3/4+': [round(float(np.mean(kl == k)), 3) for k in (1, 2, 3)] + [round(float(np.mean(kl >= 4)), 3)],
        'white run 1/2/3+': [round(float(np.mean(wl == k)), 3) for k in (1, 2)] + [round(float(np.mean(wl >= 3)), 3)],
        'lean > 10 / 20 / 35 deg': [round(float(np.mean(lean > t)), 3) for t in (10, 20, 35)],
        'coherence p10 / p50': [round(float(np.percentile(coh, q)), 3) for q in (10, 50)],
    }


def main():
    sub = sys.argv[1] if len(sys.argv) > 1 else 'gif'
    if sub == 'gif':
        files = sorted(glob.glob(os.path.join(HERE, 'gif', '*.png')))
    else:
        files = sorted(glob.glob(os.path.join(HERE, '..', sub, 'frame_*.png')))
    acc = {}
    for f in files[:6]:
        a = np.asarray(Image.open(f).convert('L')).astype(np.float64) / 255.0
        for k, v in stats(a).items():
            acc.setdefault(k, []).append(v)
    for k, vs in acc.items():
        print(k, np.round(np.mean(np.array(vs, dtype=np.float64), axis=0), 3).tolist())


if __name__ == '__main__':
    main()
