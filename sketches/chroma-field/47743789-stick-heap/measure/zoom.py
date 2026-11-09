"""Crop the reference (and our render, when it exists) and enlarge: python measure/zoom.py <ref> x0 y0 x1 y1 scale out.png"""
import sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
ref = sys.argv[1]
x0, y0, x1, y1, s = [int(a) for a in sys.argv[2:7]]
out = HERE / sys.argv[7]
a = Image.open(ref).convert('RGB').crop((x0, y0, x1, y1))
w, h = (x1 - x0) * s, (y1 - y0) * s
a = a.resize((w, h), Image.NEAREST)
ours = HERE.parent / 'renders' / 'frame_000.png'
if ours.exists():
    b = Image.open(ours).convert('RGB').crop((x0, y0, x1, y1)).resize((w, h), Image.NEAREST)
    im = Image.new('RGB', (w, h * 2 + 6))
    im.paste(a, (0, 0))
    im.paste(b, (0, h + 6))
else:
    im = a
im.save(out)
