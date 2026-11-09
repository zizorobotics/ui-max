"""Measure arena-9602191 (colour-bloom-1): extract the gif's frames, a contact sheet, the durations, how the
picture moves (the vertical shift between frames, column by column, inside and outside the panel), and the colours.
python sketches/chroma-field/9602191-drip-lobes/measure/frames.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
REF = ROOT / 'collection/arena/tools-for-generative-design/9602191-audio-visualizer-by-superposition/original.gif'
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
step = max(1, T // 12)
idx = list(range(0, T, step))[:12]
tw, th = W // 3, H // 3
sheet = Image.new('RGB', (4 * (tw + 4), 3 * (th + 16)), (255, 255, 255))
d = ImageDraw.Draw(sheet)
for n, t in enumerate(idx):
    x, y = (n % 4) * (tw + 4), (n // 4) * (th + 16)
    sheet.paste(Image.fromarray(A[t].astype(np.uint8)).resize((tw, th), Image.BOX), (x, y + 14))
    d.text((x + 2, y), str(t), fill=(0, 0, 0))
sheet.save(HERE / 'contact.png')


def best_shift(a, b, max_s=6):
    """the vertical shift s (px, + = down) that best maps a onto b"""
    best, bs = 1e18, 0
    for s in range(-max_s, max_s + 1):
        if s >= 0:
            e = ((a[:H - s] - b[s:]) ** 2).mean() if s else ((a - b) ** 2).mean()
        else:
            e = ((a[-s:] - b[:H + s]) ** 2).mean()
        if e < best:
            best, bs = e, s
    return bs, best


G = A.mean(-1)
for x0, x1, name in ((0, W // 4, 'left quarter'), (W // 3, W, 'right two thirds')):
    shifts = [best_shift(G[t][:, x0:x1], G[t + 1][:, x0:x1])[0] for t in range(T - 1)]
    print('vertical shift per frame, %s: %s' % (name, shifts))
print('frame-to-frame mean change:', ' '.join('%.1f' % np.abs(A[t + 1] - A[t]).mean() for t in range(0, T - 1, 4)))
