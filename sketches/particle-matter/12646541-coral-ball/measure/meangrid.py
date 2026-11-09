"""Time-averaged image of a gif (or of a folder of frame_*.png) with a pixel grid:
python meangrid.py <gif-or-dir> <out.png> <scale> [gain]"""
import sys, glob, os
import numpy as np
from PIL import Image, ImageDraw

src, out, scale = sys.argv[1], sys.argv[2], float(sys.argv[3])
gain = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
frames = []
if os.path.isdir(src):
    for p in sorted(glob.glob(os.path.join(src, 'frame_*.png'))):
        frames.append(np.asarray(Image.open(p).convert('RGB'), np.float32))
else:
    im = Image.open(src)
    for k in range(getattr(im, 'n_frames', 1)):
        im.seek(k)
        frames.append(np.asarray(im.convert('RGB'), np.float32))
m = np.clip(np.mean(frames, axis=0) * gain, 0, 255).astype(np.uint8)
h, w = m.shape[:2]
img = Image.fromarray(m).resize((int(w * scale), int(h * scale)), Image.NEAREST)
d = ImageDraw.Draw(img)
for x in range(0, w, 20):
    c = (90, 90, 90) if x % 100 else (200, 200, 0)
    d.line([(x * scale, 0), (x * scale, h * scale)], fill=c, width=1)
    if x % 100 == 0:
        d.text((x * scale + 2, 2), str(x), fill=(255, 255, 0))
for y in range(0, h, 20):
    c = (90, 90, 90) if y % 100 else (200, 200, 0)
    d.line([(0, y * scale), (w * scale, y * scale)], fill=c, width=1)
    if y % 100 == 0:
        d.text((2, y * scale + 2), str(y), fill=(255, 255, 0))
img.save(out)
print(len(frames), 'frames', w, h, 'mean', float(np.mean(frames)))
