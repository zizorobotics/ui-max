"""The reference's camera motion, measured: for each frame, the 2D similarity (scale, roll, shift) that best maps
frame 0's edges onto that frame's edges (brute force over scale and roll, phase correlation for the shift).

usage: python camera.py <frame0.png> <frame.png> [<frame.png> ...]
Prints per frame: scale (> 1 = closer), roll (degrees, + = counter-clockwise), shift (fractions of the width / height,
of the frame centre), and the correlation peak (how well a plain similarity explains the change; the soft phase
deforms the object, so expect lower peaks there).
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

W, H = 320, 180


def features(path):
    im = np.asarray(Image.open(path).convert('L').resize((W, H), Image.BILINEAR), dtype=np.float64) / 255.0
    im = np.log1p(im * 20.0)
    gx = ndimage.sobel(im, 1); gy = ndimage.sobel(im, 0)
    g = np.hypot(gx, gy)
    g = ndimage.gaussian_filter(g, 1.2)
    g -= g.mean()
    return g / (np.linalg.norm(g) + 1e-12)


def warp(img, s, deg):
    # output pixel p ← input at c + R⁻¹ (p − c) / s
    th = np.radians(deg)
    R = np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]])   # in (row, col) = (y, x) with y down
    M = R.T / s
    c = np.array([H / 2.0, W / 2.0])
    off = c - M @ c
    return ndimage.affine_transform(img, M, offset=off, order=1, mode='constant', cval=0.0)


def phase_peak(a, b):
    A = np.fft.fft2(a); B = np.fft.fft2(b)
    X = A * np.conj(B)
    X /= np.abs(X) + 1e-9
    r = np.fft.ifft2(X).real
    i = np.unravel_index(np.argmax(r), r.shape)
    dy, dx = i[0], i[1]
    if dy > H // 2: dy -= H
    if dx > W // 2: dx -= W
    # the true correlation at that shift (phase correlation finds it; its peak height is not comparable across warps)
    sh = np.roll(np.roll(b, dy, 0), dx, 1)
    return float((a * sh).sum()), dx, dy


def best(f0, f, scales, angles):
    out = (-1, 1, 0, 0, 0)
    for s in scales:
        for a in angles:
            w = warp(f0, s, a)
            w -= w.mean(); w /= np.linalg.norm(w) + 1e-12
            score, dx, dy = phase_peak(f, w)
            if score > out[0]: out = (score, s, a, dx, dy)
    return out


def main():
    f0 = features(sys.argv[1])
    for p in sys.argv[2:]:
        f = features(p)
        sc, s, a, dx, dy = best(f0, f, np.geomspace(0.8, 1.8, 26), np.arange(-14, 14.1, 2.0))
        sc, s, a, dx, dy = best(f0, f, s * np.geomspace(0.97, 1.03, 7), a + np.arange(-1.5, 1.51, 0.5))
        print('%-40s scale %.3f  roll %+5.1f  shift %+.3f %+.3f  peak %.3f' % (p.replace('\\', '/').split('/')[-1], s, a, dx / W, dy / H, sc))
        sys.stdout.flush()


if __name__ == '__main__':
    main()
