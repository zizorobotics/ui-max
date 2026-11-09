"""Save a small copy of a picture in this folder (for looking at it): python thumb.py <in.png> <out.png> <width>"""
import os
import sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
src, dst, w = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(os.path.join(HERE, src) if not os.path.isabs(src) else src)
h = round(im.height * w / im.width)
im.convert('RGB').resize((w, h), Image.LANCZOS).save(os.path.join(HERE, dst))
