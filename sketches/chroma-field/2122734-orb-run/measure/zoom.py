"""Crop the reference and our render side by side, enlarged: python measure/zoom.py x0 y0 x1 y1 scale out.png"""
import sys
import numpy as np
from PIL import Image

ROOT = 'C:/Users/ASUS/Documents/Claude/UI-Design/'
REF = ROOT + 'collection/arena/procedural-aesthetics/2122734-photographic-paintings/original.jpg'
OURS = ROOT + 'sketches/chroma-field/2122734-orb-run/renders/frame_000.png'
x0, y0, x1, y1, s = [int(a) for a in sys.argv[1:6]]
out = sys.argv[6]
a = Image.open(REF).convert('RGB').crop((x0, y0, x1, y1))
b = Image.open(OURS).convert('RGB').crop((x0, y0, x1, y1))
w, h = (x1 - x0) * s, (y1 - y0) * s
a = a.resize((w, h), Image.NEAREST)
b = b.resize((w, h), Image.NEAREST)
im = Image.new('RGB', (w, h * 2 + 6), (0, 0, 0))
im.paste(a, (0, 0))
im.paste(b, (0, h + 6))
im.save(ROOT + 'sketches/chroma-field/2122734-orb-run/measure/' + out)
