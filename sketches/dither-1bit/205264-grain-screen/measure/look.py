"""Zooms and first numbers for arena-205264: the line period (FFT of rows), black share, frame-to-frame motion.

python sketches/dither-1bit/205264-grain-screen/measure/look.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
GIF = os.path.join(HERE, 'gif')


def load(k):
    return np.asarray(Image.open(os.path.join(GIF, '%03d.png' % k))).astype(np.float64) / 255.0


def main():
    frames = [load(k) for k in range(14)]
    a = frames[0]
    # zooms: top-left 100 px at 6x, centre 100 px at 6x
    for name, (x, y) in {'zoom_tl': (0, 0), 'zoom_c': (200, 200), 'zoom_br': (400, 400)}.items():
        crop = (a[y:y + 100, x:x + 100] * 255).astype(np.uint8)
        Image.fromarray(crop).resize((600, 600), Image.NEAREST).save(os.path.join(HERE, name + '.png'))
    # the period across: mean power spectrum of rows
    ink = 1.0 - a
    spec = np.zeros(251)
    for row in ink:
        f = np.abs(np.fft.rfft(row - row.mean())) ** 2
        spec += f
    k = int(np.argmax(spec[5:])) + 5
    # refine by parabola
    y0, y1, y2 = spec[k - 1], spec[k], spec[k + 1]
    kk = k + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2)
    print('row spectrum peak bin', k, 'refined', round(kk, 3), 'period px', round(500 / kk, 4), 'lines across', round(kk, 2))
    top = np.argsort(spec)[::-1][:8]
    print('top bins', [(int(b), round(spec[b] / spec[k], 3)) for b in top])
    # column spectrum (along y), for comparison
    specy = np.zeros(251)
    for col in ink.T:
        specy += np.abs(np.fft.rfft(col - col.mean())) ** 2
    print('column spectrum top bins', [(int(b), round(specy[b] / spec[k], 4)) for b in np.argsort(specy)[::-1][:6]])
    # ink share per frame and mean
    print('ink mean per frame', [round(float((1 - f).mean()), 4) for f in frames])
    # frame-to-frame: best integer shift between consecutive frames (correlation over +-8 px)
    for t in range(13):
        A = frames[t] - frames[t].mean()
        B = frames[t + 1] - frames[t + 1].mean()
        best = None
        for dy in range(-8, 9):
            for dx in range(-8, 9):
                a2 = A[max(0, dy):500 + min(0, dy), max(0, dx):500 + min(0, dx)]
                b2 = B[max(0, -dy):500 + min(0, -dy), max(0, -dx):500 + min(0, -dx)]
                c = float((a2 * b2).mean())
                if best is None or c > best[0]:
                    best = (c, dx, dy)
        same = float(np.abs(frames[t + 1] - frames[t]).mean())
        print('frame', t, '->', t + 1, 'best shift (dx, dy)', best[1:], 'corr', round(best[0], 4), 'mean |diff|', round(same, 4))
    # does the last frame lead back to the first?
    print('frame 13 -> 0 mean |diff|', round(float(np.abs(frames[0] - frames[13]).mean()), 4))


if __name__ == '__main__':
    main()
