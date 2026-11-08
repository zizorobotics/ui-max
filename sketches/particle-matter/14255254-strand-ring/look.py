"""Crop and enlarge parts of the reference (or of a render) to read the strands. noir-line-1, CPU only.
    python sketches/particle-matter/14255254-strand-ring/look.py <name> <x0> <y0> <x1> <y1> [scale] [render]
writes look/<name>.png in this folder; with "render" it crops renders/frame_000.png instead of the reference.
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'particles-iqyk9i8fgfe', '14255254-pflow-coloring-f158-770x433-jpg', 'original.jpg')

name, x0, y0, x1, y1 = sys.argv[1], *map(int, sys.argv[2:6])
scale = float(sys.argv[6]) if len(sys.argv) > 6 else 3
src = os.path.join(HERE, 'renders', 'frame_000.png') if len(sys.argv) > 7 and sys.argv[7] == 'render' else REF
im = Image.open(src).convert('RGB').crop((x0, y0, x1, y1))
im = im.resize((int((x1 - x0) * scale), int((y1 - y0) * scale)), Image.LANCZOS)
os.makedirs(os.path.join(HERE, 'look'), exist_ok=True)
im.save(os.path.join(HERE, 'look', name + '.png'))
print(os.path.join('look', name + '.png'), im.size)
