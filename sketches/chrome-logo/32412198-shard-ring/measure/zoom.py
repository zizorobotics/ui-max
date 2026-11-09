"""Side by side: the reference's emblem and ours, cropped and enlarged (nearest), to judge by eye.
    python sketches/chrome-logo/32412198-shard-ring/measure/zoom.py [frame.png] [x0 y0 x1 y1] [k]
"""
import sys
from PIL import Image

REF = 'collection/arena/demoscene-logos/32412198-ul16end-png/original.png'
OURS = sys.argv[1] if len(sys.argv) > 1 else 'sketches/chrome-logo/32412198-shard-ring/renders/frame_000.png'
box = tuple(int(v) for v in sys.argv[2:6]) if len(sys.argv) > 5 else (500, 350, 790, 710)
k = int(sys.argv[6]) if len(sys.argv) > 6 else 2
a = Image.open(REF).convert('RGB').crop(box)
b = Image.open(OURS).convert('RGB').crop(box)
w, h = a.size
out = Image.new('RGB', (w * 2 * k + 8, h * k), (255, 255, 255))
out.paste(a.resize((w * k, h * k), Image.NEAREST), (0, 0))
out.paste(b.resize((w * k, h * k), Image.NEAREST), (w * k + 8, 0))
out.save('sketches/chrome-logo/32412198-shard-ring/measure/zoom.png')
print('zoom.png', out.size)
