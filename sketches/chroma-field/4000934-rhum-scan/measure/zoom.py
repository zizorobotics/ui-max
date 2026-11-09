"""Crop and enlarge (nearest) a region of one or two images side by side, to look at grain.
python zoom.py <image> <x> <y> <w> <h> <scale> <out.png> [<image2>]
"""
import sys
from PIL import Image

src, x, y, w, h, s, out = sys.argv[1], *map(int, sys.argv[2:7]), sys.argv[7]
ims = [Image.open(src).convert('RGB')]
if len(sys.argv) > 8:
    ims.append(Image.open(sys.argv[8]).convert('RGB'))
crops = [im.crop((x, y, x + w, y + h)).resize((w * s, h * s), Image.NEAREST) for im in ims]
sheet = Image.new('RGB', (w * s * len(crops) + 8 * (len(crops) - 1), h * s), (255, 255, 255))
for k, c in enumerate(crops):
    sheet.paste(c, (k * (w * s + 8), 0))
sheet.save(out)
print('wrote', out, sheet.size)
