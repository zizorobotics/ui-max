# Cut a region out of a capture and enlarge it without smoothing, to see the actual pixels.
#   python projects/yascuts-pole/measure/zoom.py in.png out.png x y w h [scale]
# Several regions side by side: repeat x y w h (the scale comes last, once).
import sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
nums = [int(v) for v in sys.argv[3:]]
scale = nums.pop() if len(nums) % 4 == 1 else 1
img = Image.open(src).convert('RGB')
tiles = []
for i in range(0, len(nums), 4):
    x, y, w, h = nums[i:i + 4]
    tiles.append(img.crop((x, y, x + w, y + h)).resize((w * scale, h * scale), Image.NEAREST))
gap = 12
sheet = Image.new('RGB', (sum(t.width for t in tiles) + gap * (len(tiles) - 1), max(t.height for t in tiles)), (128, 0, 128))
x = 0
for t in tiles:
    sheet.paste(t, (x, 0))
    x += t.width + gap
sheet.save(dst)
print(dst, sheet.size)
