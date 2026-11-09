"""Measure arena-4000934 frame by frame (colour-bloom-1).

Extracts the gif's own frames, then prints: durations, the 2 px grid test, the grain (residual after a blur:
amplitude per channel, how mono it is, its size by autocorrelation), the slow field as a coarse grid of colour
tracks over time (the 'local-motion-map' the researcher asked for), and writes the time-mean and a blurred mean.
Run: python sketches/chroma-field/4000934-rhum-scan/measure/frames.py
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
REF = ROOT / 'collection/arena/effects-dithering-halftone/4000934-mat-as-elichabehere-rhum/original.gif'
OUT = HERE / 'gif'
OUT.mkdir(exist_ok=True)


def srgb_to_lin(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_oklab(rgb):
    l = 0.4122214708 * rgb[..., 0] + 0.5363325363 * rgb[..., 1] + 0.0514459929 * rgb[..., 2]
    m = 0.2119034982 * rgb[..., 0] + 0.6806995451 * rgb[..., 1] + 0.1073969566 * rgb[..., 2]
    s = 0.0883024619 * rgb[..., 0] + 0.2817188376 * rgb[..., 1] + 0.6299787005 * rgb[..., 2]
    l, m, s = np.cbrt(l), np.cbrt(m), np.cbrt(s)
    L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    b = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    return np.stack([L, a, b], -1)


def hexof(c):
    c = np.clip(np.round(c), 0, 255).astype(int)
    return '#%02x%02x%02x' % tuple(c)


im = Image.open(REF)
frames, durs = [], []
i = 0
while True:
    try:
        im.seek(i)
    except EOFError:
        break
    fr = im.convert('RGB')
    fr.save(OUT / ('f_%03d.png' % i))
    frames.append(np.asarray(fr).astype(np.float64))
    durs.append(im.info.get('duration', 0))
    i += 1
A = np.stack(frames)          # T, H, W, 3
T, H, W, _ = A.shape
print('frames', T, 'size', W, H, 'durations', sorted(set(durs)), 'total ms', sum(durs))

# 2 px grid: are horizontal pairs (2k, 2k+1) more alike than (2k+1, 2k+2)?
for axis, name in ((2, 'x'), (1, 'y')):
    d = np.abs(np.diff(A, axis=axis)).mean(axis=-1)
    if axis == 2:
        even, odd = d[:, :, 0::2].mean(), d[:, :, 1::2].mean()
    else:
        even, odd = d[:, 0::2, :].mean(), d[:, 1::2, :].mean()
    print('grid', name, 'diff within pair (even) %.2f  across pairs (odd) %.2f' % (even, odd))

# grain: residual against a gaussian blur of each frame (display values)
res_all, blur_all = [], []
for t in range(T):
    img = Image.fromarray(A[t].astype(np.uint8))
    bl = np.asarray(img.filter(ImageFilter.GaussianBlur(4))).astype(np.float64)
    blur_all.append(bl)
    res_all.append(A[t] - bl)
R = np.stack(res_all)
B = np.stack(blur_all)
inner = (slice(None), slice(8, H - 8), slice(8, W - 8))
Ri = R[inner]
print('grain sigma per channel (0-255): r %.2f g %.2f b %.2f' % tuple(Ri.reshape(-1, 3).std(0)))
lum = Ri.mean(-1)
print('grain sigma of the mean (mono part) %.2f' % lum.std())
cc = np.corrcoef(Ri.reshape(-1, 3).T)
print('grain channel correlation rg %.2f rb %.2f gb %.2f' % (cc[0, 1], cc[0, 2], cc[1, 2]))
for lag in (1, 2, 3):
    a = lum[:, :, :-lag].ravel()
    b = lum[:, :, lag:].ravel()
    ay = lum[:, :-lag, :].ravel()
    by = lum[:, lag:, :].ravel()
    print('grain autocorr lag %d: x %.2f  y %.2f' % (lag, np.corrcoef(a, b)[0, 1], np.corrcoef(ay, by)[0, 1]))
# frame to frame: is the grain re-rolled? correlation of residuals between consecutive frames
ct = [np.corrcoef(lum[t].ravel(), lum[t + 1].ravel())[0, 1] for t in range(T - 1)]
print('grain corr between consecutive frames: mean %.2f' % np.mean(ct))
# grain amplitude against the local brightness (does it vary with tone?)
Lb = B[inner].mean(-1)
bins = np.linspace(0, 255, 9)
idx = np.digitize(Lb.ravel(), bins)
row = []
for k in range(1, 9):
    sel = idx == k
    if sel.sum() > 500:
        row.append('%d-%d: %.1f' % (bins[k - 1], bins[k], lum.ravel()[sel].std()))
print('grain sigma by blurred luma:', ' | '.join(row))
# grain sign: skew (dark specks or light specks?)
x = lum.ravel()
print('grain skew %.2f (negative: dark specks dominate)' % (((x - x.mean()) ** 3).mean() / x.std() ** 3))
# per-channel residual relative to the colour: does the grain carry the hue or go grey?
# fraction of pixels whose residual is near-equal in r, g, b
spread = Ri.std(-1)
print('residual spread across channels median %.2f vs mono magnitude median %.2f' % (np.median(spread), np.median(np.abs(lum))))

# time mean and blurred mean
mean = A.mean(0)
Image.fromarray(np.clip(mean, 0, 255).astype(np.uint8)).save(HERE / 'mean.png')
bm = Image.fromarray(np.clip(mean, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))
bm.save(HERE / 'mean_blur.png')

# coarse colour tracks: an 8 x 6 grid of cells, the blurred frame's mean colour per cell per frame
gx, gy = 8, 6
cw, ch = W // gx, H // gy
tracks = {}
for j in range(gy):
    for k in range(gx):
        cell = B[:, j * ch:(j + 1) * ch, k * cw:(k + 1) * cw].reshape(T, -1, 3).mean(1)
        tracks['%d,%d' % (k, j)] = [hexof(c) for c in cell]
for t in (0, 7, 14, 21, 28):
    print('frame %2d' % t)
    for j in range(gy):
        print('   ' + ' '.join(tracks['%d,%d' % (k, j)][t] for k in range(gx)))
# how much each cell's colour moves over time (OKLab distance from its mean, max over frames)
print('cell drift (max OKLab distance from the cell mean over time) x100:')
for j in range(gy):
    vals = []
    for k in range(gx):
        cell = B[:, j * ch:(j + 1) * ch, k * cw:(k + 1) * cw].reshape(T, -1, 3).mean(1)
        lab = lin_to_oklab(srgb_to_lin(cell))
        vals.append('%5.1f' % (100 * np.sqrt(((lab - lab.mean(0)) ** 2).sum(-1)).max()))
    print('   ' + ' '.join(vals))
json.dump({'durations': durs, 'tracks': tracks, 'grid': [gx, gy]}, open(HERE / 'tracks.json', 'w'), indent=1)
print('wrote', OUT, 'mean.png mean_blur.png tracks.json')
