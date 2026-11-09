"""The reference's logo and ours, cropped and enlarged (nearest), stacked, to judge by eye.
    python sketches/chrome-logo/32412051-scoopex/measure/zoom.py [ours.png|-] [x0 y0 x1 y1] [k]
"""
import sys
from PIL import Image

REF = 'collection/arena/demoscene-logos/32412051-amber-v-png/original.png'
OURS = sys.argv[1] if len(sys.argv) > 1 else 'sketches/chrome-logo/32412051-scoopex/renders/frame_000.png'
box = tuple(int(v) for v in sys.argv[2:6]) if len(sys.argv) > 5 else (0, 232, 724, 380)
k = int(sys.argv[6]) if len(sys.argv) > 6 else 2
a = Image.open(REF).convert('RGB').crop(box)
w, h = a.size
imgs = [a] if OURS == '-' else [a, Image.open(OURS).convert('RGB').crop(box)]
out = Image.new('RGB', (w * k, (h * k + 6) * len(imgs)), (255, 255, 255))
for i, im in enumerate(imgs):
    out.paste(im.resize((w * k, h * k), Image.NEAREST), (0, i * (h * k + 6)))
out.save('sketches/chrome-logo/32412051-scoopex/measure/zoom.png')
print('zoom.png', out.size)
