"""Measure arena-29855773 frame by frame (colour-bloom-1): extract the gif's frames, a contact sheet of every 6th
frame, durations, the loop (which frame comes back to frame 0), the grain (as in 4000934), and the colour families.
python sketches/chroma-field/29855773-heat-halo/measure/frames.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
REF = ROOT / 'collection/arena/glitch-6l4oe1s6un0/29855773-https-fromform-nl-project-fairphone/original.gif'
OUT = HERE / 'gif'
OUT.mkdir(exist_ok=True)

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
A = np.stack(frames)
T, H, W, _ = A.shape
print('frames', T, 'size', W, H, 'durations', sorted(set(durs)), 'total ms', sum(durs))

# contact sheet: every 6th frame at 1/4 size with its number
step, tw, th = 6, W // 4, H // 4
idx = list(range(0, T, step))
cols = 8
rows = (len(idx) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (tw + 4), rows * (th + 16)), (255, 255, 255))
d = ImageDraw.Draw(sheet)
for n, t in enumerate(idx):
    x, y = (n % cols) * (tw + 4), (n // cols) * (th + 16)
    sheet.paste(Image.fromarray(A[t].astype(np.uint8)).resize((tw, th), Image.BOX), (x, y + 14))
    d.text((x + 2, y), str(t), fill=(0, 0, 0))
sheet.save(HERE / 'contact.png')

# the loop: distance of every frame to frame 0 and to frame 10 (small and blurred)
small = np.stack([np.asarray(Image.fromarray(a.astype(np.uint8)).resize((60, 36), Image.BOX)).astype(np.float64) for a in A])
for ref_t in (0, 10, 30):
    dist = np.sqrt(((small - small[ref_t]) ** 2).mean((1, 2, 3)))
    near = [t for t in np.argsort(dist) if abs(t - ref_t) > 5][:5]
    print('frames closest to %d:' % ref_t, ', '.join('%d (%.1f)' % (t, dist[t]) for t in near), ' median distance %.1f' % np.median(dist))

# per-frame mean colour and frame-to-frame change, every 10th frame
for t in range(0, T, 10):
    m = A[t].mean((0, 1))
    ch = np.abs(A[t] - A[t - 1]).mean() if t else 0
    print('frame %3d mean #%02x%02x%02x change %.1f' % (t, *np.round(m).astype(int), ch))

# grain: residual against a blur, mono share, neighbour and frame-to-frame correlation (frames 0-40)
R = []
for t in range(0, 40):
    img = Image.fromarray(A[t].astype(np.uint8))
    R.append(A[t] - np.asarray(img.filter(ImageFilter.GaussianBlur(4))).astype(np.float64))
R = np.stack(R)[:, 8:-8, 8:-8]
lum = R.mean(-1)
print('grain sigma per channel r %.2f g %.2f b %.2f, mono %.2f' % (*R.reshape(-1, 3).std(0), lum.std()))
cc = np.corrcoef(R.reshape(-1, 3).T)
print('grain channel correlation rg %.2f rb %.2f gb %.2f' % (cc[0, 1], cc[0, 2], cc[1, 2]))
for lag in (1, 2):
    print('grain lag %d: x %.2f y %.2f' % (lag, np.corrcoef(lum[:, :, :-lag].ravel(), lum[:, :, lag:].ravel())[0, 1],
                                          np.corrcoef(lum[:, :-lag, :].ravel(), lum[:, lag:, :].ravel())[0, 1]))
print('grain corr between consecutive frames %.2f' % np.mean([np.corrcoef(lum[t].ravel(), lum[t + 1].ravel())[0, 1] for t in range(len(lum) - 1)]))
print('distinct colours in frame 0:', len(set(map(tuple, A[0].reshape(-1, 3).astype(int)))))
print('wrote', OUT, 'contact.png')
