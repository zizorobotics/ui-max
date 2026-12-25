# Cut the same region out of several pictures and set the cuts side by side, enlarged: for looking closely at a part.
#   python crop.py <out.png> <x,y,w,h> <scale> <picture> [<picture> …]
import sys
from PIL import Image

out, box, scale, files = sys.argv[1], [int(v) for v in sys.argv[2].split(',')], int(sys.argv[3]), sys.argv[4:]
x, y, w, h = box
cuts = [Image.open(f).convert('RGB').crop((x, y, x + w, y + h)).resize((w * scale, h * scale), Image.NEAREST) for f in files]
sheet = Image.new('RGB', (sum(c.width for c in cuts) + 8 * (len(cuts) - 1), cuts[0].height), (40, 40, 40))
at = 0
for c in cuts:
    sheet.paste(c, (at, 0)); at += c.width + 8
sheet.save(out)
print('wrote', out, sheet.size)
