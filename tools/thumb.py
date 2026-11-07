"""A small preview from a rendered frame: python tools/thumb.py in.png out.png [width=320]."""
import sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
width = int(sys.argv[3]) if len(sys.argv) > 3 else 320
im = Image.open(src).convert("RGB")
h = max(1, round(im.height * width / im.width))
im.resize((width, h), Image.LANCZOS).save(dst, optimize=True)
print(dst, f"{width}x{h}")
