# Contact sheet of the reference's own frames (extracted into ../ref/fNN.png), for reading the motion by eye.
# usage: python sheet.py <first> <step> <count> <scale> <out.png>
import sys
from PIL import Image, ImageDraw

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
first, step, count = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
scale = float(sys.argv[4])
out = sys.argv[5]
frames = [first + k * step for k in range(count)]
ims = [Image.open(f'{here}/../ref/f{f % 60:02d}.png') for f in frames]
w, h = ims[0].size
tw, th = int(w * scale), int(h * scale)
cols = min(4, len(ims))
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (tw + 4), rows * (th + 16)), (40, 40, 40))
d = ImageDraw.Draw(sheet)
for k, (f, im) in enumerate(zip(frames, ims)):
    x, y = (k % cols) * (tw + 4), (k // cols) * (th + 16)
    sheet.paste(im.resize((tw, th), Image.LANCZOS), (x, y + 14))
    d.text((x + 2, y + 1), f'f{f % 60:02d}', fill=(255, 255, 0))
sheet.save(out)
print(out, sheet.size)
