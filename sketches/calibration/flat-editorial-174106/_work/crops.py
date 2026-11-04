"""Enlarged crops of the reference's blocks, for looking."""
import os
import sys
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
frame = sys.argv[1] if len(sys.argv) > 1 else 'f00'
im = Image.open(os.path.join(here, 'ref', frame + '.png')).convert('RGB')
blocks = {
    'A_alle': (30, 28, 415, 286),
    'B_two': (410, 58, 546, 284),
    'C_kunst': (52, 280, 316, 690),
    'D_hex': (310, 280, 572, 510),
    'E_art': (52, 680, 316, 762),
    'F_grid': (312, 505, 568, 762),
}
only = sys.argv[2:] or list(blocks)
for name in only:
    box = blocks[name]
    c = im.crop(box)
    z = 3 if max(c.size) < 300 else 2
    c = c.resize((c.size[0] * z, c.size[1] * z), Image.NEAREST)
    c.save(os.path.join(here, f'crop_{frame}_{name}.png'))
    print(name, box, 'zoom', z)
