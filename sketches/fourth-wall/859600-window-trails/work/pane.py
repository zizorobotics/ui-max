# The newest window per frame: its black pane is the darkest s x s square (box mean of luma) over the frame; prints the
# square's top-left and mean, and the global shift of the frame against frame 0 (phase correlation on the editor area)
# to separate the camera's shake from the window's drag. usage: python pane.py <s>
import sys
import numpy as np
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
s = int(sys.argv[1])
N = 68
W = np.array([0.2126, 0.7152, 0.0722])
L = [np.asarray(Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB')).astype(float) / 255.0 @ W for f in range(N)]


def boxmean(a, s):
    c = np.cumsum(np.cumsum(np.pad(a, ((1, 0), (1, 0))), axis=0), axis=1)
    return (c[s:, s:] - c[:-s, s:] - c[s:, :-s] + c[:-s, :-s]) / (s * s)


def shift(a, b):
    A, B = np.fft.fft2(a - a.mean()), np.fft.fft2(b - b.mean())
    r = np.real(np.fft.ifft2(A * np.conj(B) / (np.abs(A * np.conj(B)) + 1e-9)))
    k = np.unravel_index(np.argmax(r), r.shape)
    dy, dx = [v if v <= n // 2 else v - n for v, n in zip(k, r.shape)]
    return dx, dy


ed0 = L[0][20:200, 0:120]   # the editor's left part and the small window: the camera's reference
for f in range(N):
    m = boxmean(L[f][5:215, 100:330], s)
    k = np.unravel_index(np.argmin(m), m.shape)
    dx, dy = shift(L[f][20:200, 0:120], ed0)
    print(f'f{f:02d} pane top-left ({k[1] + 100:3d},{k[0] + 5:3d}) mean {m[k]:.3f}  camera shift ({dx:+d},{dy:+d})')
