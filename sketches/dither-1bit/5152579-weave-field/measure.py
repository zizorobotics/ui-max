"""Measures of arena-5152579 for the weave-field piece (reads the gif's own 25 frames from ref/).

  python sketches/dither-1bit/5152579-weave-field/measure.py

Prints: the screen (the 8 x 8 cell of the 640 x 480 source the gif was cut down from by nearest neighbour, as the share
of frames each cell position is exactly black), the per-frame mean colour (the swing, as keys), the time-averaged
picture on a coarse grid (the oval and the dark rim), and writes ref/mean.png (the 25-frame mean, box-blurred).
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
frames = [np.array(Image.open(HERE / "ref" / f"f{i:02d}.png").convert("RGB")).astype(float) for i in range(25)]
a = np.stack(frames)
H, W = a.shape[1], a.shape[2]
SW, SH = 640, 480

# the screen: source cell position of every output pixel (nearest neighbour, floor)
sx = np.floor(np.arange(W) * SW / W).astype(int) % 8
sy = np.floor(np.arange(H) * SH / H).astype(int) % 8
idx = (sy[:, None] * 8 + sx[None, :]).ravel()
black = (a.sum(3) == 0).mean(0).ravel()
share = (np.bincount(idx, black, 64) / np.bincount(idx, None, 64)).reshape(8, 8)
print("black share per cell position (row = source y % 8, column = source x % 8):")
print(np.array2string(np.round(share, 3), separator=", "))

# the swing: per-frame mean colour, as gains over the loop mean
means = a.reshape(25, -1, 3).mean(1)
loop = means.mean(0)
print("loop mean", np.round(loop, 1).tolist())
for c, name in enumerate("rgb"):
    keys = [[i, round(float(means[i, c] / loop[c]), 3)] for i in range(25)]
    print(f"gain {name}:", keys)

# the time-averaged picture, coarse
mean = a.mean(0)
img = Image.fromarray(np.clip(mean, 0, 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(12))
img.save(HERE / "ref" / "mean.png")
m = np.asarray(img).astype(float)
gy, gx = 6, 8
print("time mean on an 8 x 6 grid (sRGB):")
for j in range(gy):
    row = []
    for i in range(gx):
        blk = m[j * H // gy:(j + 1) * H // gy, i * W // gx:(i + 1) * W // gx].reshape(-1, 3).mean(0)
        row.append("#%02x%02x%02x" % tuple(int(v) for v in blk))
    print(" ".join(row))
lum = mean.mean(2)
print("luma by column band:", [round(float(lum[:, i * W // 8:(i + 1) * W // 8].mean()), 1) for i in range(8)])
print("luma by row band:", [round(float(lum[j * H // 6:(j + 1) * H // 6].mean()), 1) for j in range(6)])

# the screen as an ordered dither: per cell position, the local tone at which a pixel turns from dark to lit.
# lit = display luma above DARK; local tone = the lit share in a 15 px box around the pixel (the field's tone).
DARK = 0.1
luma = (0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]) / 255.0
lit = (luma > DARK).astype(float)
bins = np.linspace(0, 1, 21)
thr = np.zeros(64)
for f in range(25):
    pass
local = np.stack([np.asarray(Image.fromarray((lit[f] * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(7))).astype(float) / 255
                  for f in range(25)])
li, lo = lit.reshape(25, -1), local.reshape(25, -1)
cells = np.tile(idx, 25)
li, lo = li.ravel(), lo.ravel()
b = np.clip(np.digitize(lo, bins) - 1, 0, 19)
table = np.zeros((64, 20))
for c in range(64):
    sel = cells == c
    n = np.bincount(b[sel], None, 20)
    s = np.bincount(b[sel], li[sel], 20)
    table[c] = np.where(n > 30, s / np.maximum(n, 1), np.nan)
centres = (bins[:-1] + bins[1:]) / 2
for c in range(64):
    p = table[c]
    ok = ~np.isnan(p)
    # first tone bin where the lit probability passes one half
    above = np.where(ok & (p >= 0.5))[0]
    thr[c] = centres[above[0]] if len(above) else 1.0
print("ordered-dither thresholds (local lit share where P(lit) passes 1/2), row = y % 8:")
print(np.array2string(thr.reshape(8, 8), separator=", ", precision=3))
print("lit share overall", round(float(lit.mean()), 3))
