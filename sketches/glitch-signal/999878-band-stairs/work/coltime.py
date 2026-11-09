# Column-over-time images: for each listed x, an image whose columns are frames (each `wide` px) and whose rows are the
# reference's rows at that x. Shows how fast the bands sink and where the clip cuts.
# usage: python coltime.py <out.png> <wide> x1 x2 ...
import sys
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
out, wide = sys.argv[1], int(sys.argv[2])
xs = [int(a) for a in sys.argv[3:]]
frames = [Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB') for f in range(60)]
H = frames[0].size[1]
sheet = Image.new('RGB', (len(xs) * (60 * wide + 6), H), (255, 255, 0))
for k, x in enumerate(xs):
    for f, im in enumerate(frames):
        col = im.crop((x, 0, x + 1, H)).resize((wide, H), Image.NEAREST)
        sheet.paste(col, (k * (60 * wide + 6) + f * wide, 0))
sheet.save(out)
print(out, sheet.size)
