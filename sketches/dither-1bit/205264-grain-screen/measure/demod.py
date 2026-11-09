"""Phase demodulation of arena-205264's line screen: the sideways push D(x, y) per frame, its scale, and how it moves.

The lines are the level sets of phase = (x + D(x, y, t)) / period. Per row: the analytic signal of the ink around the
carrier, unwrapped along x; D = phase * period - x. Rows are tied by unwrapping the left column down y.

python sketches/dither-1bit/205264-grain-screen/measure/demod.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
N = 500


def load(k):
    return 1.0 - np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64) / 255.0


def analytic_rows(ink, lo, hi):
    s = ink - ink.mean(axis=1, keepdims=True)
    F = np.fft.fft(s, axis=1)
    f = np.fft.fftfreq(N) * N
    mask = (f >= lo) & (f <= hi)
    return np.fft.ifft(F * mask[None, :], axis=1)


def field(ink, lo, hi):
    z = analytic_rows(ink, lo, hi)
    ph = np.unwrap(np.angle(z), axis=1)  # along x
    # tie rows: unwrap the left column's phase down y
    col = np.unwrap(ph[:, 0])
    ph = ph + (col - ph[:, 0])[:, None]
    return ph, np.abs(z)


def main():
    stats = []
    fields = []
    for k in range(14):
        ink = load(k)
        ph, amp = field(ink, 120, 230)
        cycles = (ph[:, -1] - ph[:, 0]) / (2 * np.pi)
        period = (N - 1) / cycles.mean()
        D = ph / (2 * np.pi) * period - np.arange(N)[None, :]
        D -= D.mean()
        fields.append(D)
        dDx = np.diff(D, axis=1)
        stats.append((k, round(float(cycles.mean()), 2), round(float(period), 4), round(float(D.std()), 2), round(float(D.min()), 1), round(float(D.max()), 1),
                      round(float((dDx < -1).mean()), 4)))
    print('frame, cycles per row, base period, D std, D min, D max, share of folds (dD/dx < -1)')
    for s in stats:
        print(s)
    D = fields[0]
    # scale of D: mean power spectra along x and along y
    sx = np.zeros(N // 2 + 1)
    for row in D:
        sx += np.abs(np.fft.rfft(row - row.mean())) ** 2
    sy = np.zeros(N // 2 + 1)
    for col in D.T:
        sy += np.abs(np.fft.rfft(col - col.mean())) ** 2
    def centroid(s):
        k = np.arange(len(s))
        return float((s[1:60] * k[1:60]).sum() / s[1:60].sum())
    print('D spectrum centroid (cycles per 500 px): along x', round(centroid(sx), 2), 'along y', round(centroid(sy), 2))
    print('D power along x, bins 1..20', [round(float(v / sx[1:].max()), 3) for v in sx[1:21]])
    print('D power along y, bins 1..20', [round(float(v / sy[1:].max()), 3) for v in sy[1:21]])
    # motion of D between frames: best shift of D(t+1) against D(t) and the residual
    for t in range(13):
        A = fields[t] - fields[t].mean()
        B = fields[t + 1] - fields[t + 1].mean()
        best = None
        for dy in range(-12, 13, 2):
            for dx in range(-12, 13, 2):
                a2 = A[60 + dy:440 + dy, 60 + dx:440 + dx]
                b2 = B[60:440, 60:440]
                r = float(np.abs(a2 - b2).mean())
                if best is None or r < best[0]:
                    best = (r, dx, dy)
        print('D', t, '->', t + 1, 'best shift', best[1:], 'resid', round(best[0], 3), 'unshifted', round(float(np.abs(A[60:440, 60:440] - B[60:440, 60:440]).mean()), 3))
    # images: D of frames 0 and 1 (grey, +-3 std), and the wrapped residual (moire)
    for k in (0, 1, 7):
        D = fields[k]
        g = np.clip(128 + D / (3 * D.std()) * 127, 0, 255).astype(np.uint8)
        Image.fromarray(g).save(os.path.join(HERE, 'D_%02d.png' % k))
    np.save(os.path.join(HERE, 'D.npy'), np.array(fields, dtype=np.float32))


if __name__ == '__main__':
    main()
