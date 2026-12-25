"""Side by side: the reference frame and ours, each at half size, with labels.

usage: python side.py <reference.png> <ours.png> <out.png> [label]
"""
import sys
from PIL import Image, ImageDraw

ref, ours, out = sys.argv[1:4]
label = sys.argv[4] if len(sys.argv) > 4 else ''
a = Image.open(ref).convert('RGB')
b = Image.open(ours).convert('RGB')
w, h = 960, 540
a = a.resize((w, h), Image.LANCZOS)
b = b.resize((w, h), Image.LANCZOS)
im = Image.new('RGB', (w * 2 + 8, h + 28), (40, 40, 40))
im.paste(a, (0, 28))
im.paste(b, (w + 8, 28))
d = ImageDraw.Draw(im)
d.text((8, 7), 'reference (MetaLab star)', fill=(230, 230, 230))
d.text((w + 16, 7), 'ours (UI Max Y) ' + label, fill=(230, 230, 230))
im.save(out)
