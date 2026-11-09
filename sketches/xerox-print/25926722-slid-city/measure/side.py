"""Side by side crops of the reference and our render: python side.py x0 y0 x1 y1 out.png [scale]"""
import os
import sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '25926722-bruno-munari-xerografia-originale-1968', 'original.png')
OURS = os.path.join(HERE, '..', 'renders', 'frame_000.png')
x0, y0, x1, y1 = (int(v) for v in sys.argv[1:5])
out = sys.argv[5]
k = float(sys.argv[6]) if len(sys.argv) > 6 else 1.0
tiles = [Image.open(p).convert('RGB').crop((x0, y0, x1, y1)) for p in (REF, OURS)]
w, h = round((x1 - x0) * k), round((y1 - y0) * k)
tiles = [t.resize((w, h), Image.LANCZOS) for t in tiles]
sheet = Image.new('RGB', (w * 2 + 8, h), (0, 0, 0))
sheet.paste(tiles[0], (0, 0))
sheet.paste(tiles[1], (w + 8, 0))
sheet.save(os.path.join(HERE, out))
