"""Extract arena-9600294's own gif frames into ./gif/ and a contact sheet of every k-th frame.

    python sketches/type-ascii/9600294-ribbon-text/frames.py [k] [--sheet <out.png>]
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
GIF = ROOT / "collection/arena/tools-for-generative-design/9600294-this-amp-then/original.gif"

argv = sys.argv[1:]
k = int(argv[0]) if argv and not argv[0].startswith("--") else 10
out = HERE / "gif"
out.mkdir(exist_ok=True)
im = Image.open(GIF)
n = im.n_frames
durs = []
picks = []
for i in range(n):
    im.seek(i)
    fr = im.convert("RGB")
    durs.append(im.info.get("duration"))
    fr.save(out / f"{i:03d}.png")
    if i % k == 0:
        picks.append((i, fr.resize((180, 180))))
print(f"{n} frames, durations {sorted(set(durs))}")
if "--sheet" in argv:
    cols = 8
    rows = (len(picks) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * 184, rows * 198), (30, 30, 30))
    d = ImageDraw.Draw(sheet)
    for j, (i, t) in enumerate(picks):
        x, y = (j % cols) * 184, (j // cols) * 198
        sheet.paste(t, (x, y + 16))
        d.text((x + 4, y + 2), f"{i}", fill=(255, 255, 0))
    p = Path(argv[argv.index("--sheet") + 1])
    sheet.save(p)
    print("sheet", p)
