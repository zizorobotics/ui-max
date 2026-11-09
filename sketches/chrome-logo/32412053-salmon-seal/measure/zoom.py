"""The reference's emblem and ours, cropped and enlarged (nearest), stacked, to judge by eye.
    python sketches/chrome-logo/32412053-salmon-seal/measure/zoom.py [ours.png|-] [x0 y0 x1 y1] [k] [out-name]
"""
import sys
from PIL import Image

REF = 'collection/arena/demoscene-logos/32412053-95-12-png/original.png'
OURS = sys.argv[1] if len(sys.argv) > 1 else 'sketches/chrome-logo/32412053-salmon-seal/renders/frame_000.png'
box = tuple(int(v) for v in sys.argv[2:6]) if len(sys.argv) > 5 else (190, 140, 430, 330)
k = int(sys.argv[6]) if len(sys.argv) > 6 else 3
name = sys.argv[7] if len(sys.argv) > 7 else 'zoom.png'
a = Image.open(REF).convert('RGB').crop(box)
w, h = a.size
imgs = [a] if OURS == '-' else [a, Image.open(OURS).convert('RGB').crop(box)]
out = Image.new('RGB', (w * k * len(imgs) + 6 * (len(imgs) - 1), h * k), (255, 255, 255))
for i, im in enumerate(imgs):
    out.paste(im.resize((w * k, h * k), Image.NEAREST), (i * (w * k + 6), 0))
out.save('sketches/chrome-logo/32412053-salmon-seal/measure/' + name)
print(name, out.size)
