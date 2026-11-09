"""A contact sheet: the reference's box beside candidate stand-in crops, each grey, at one height.
Run: python sketches/xerox-print/1868947-telescope-spread/measure/sheet.py
"""
import os
import sys

from PIL import Image, ImageOps

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from standin import CANDIDATES, REF, HERE  # noqa: E402

PICKS = {
    'right': ((450, 0, 1080, 1080), [('sheridan-5328957', [0.433, 0.0, 0.567, 0.16], True), ('sonia-5328912', [0.661, 0.133, 0.78, 0.333], False),
                                     ('sonia-5328912', [0.147, 0.8, 0.265, 1.0], True), ('bearden-1371812', [0.273, 0.0, 0.454, 0.4], True)]),
    'top': ((82, 37, 408, 182), [('sheridan-5328957', [0.417, 0.704, 0.917, 0.859], False), ('sonia-5328912', [0.233, 0.596, 0.883, 0.881], False),
                                 ('warhol-1371884', [0.0, 0.722, 0.4, 0.856], False), ('zine-4083612', [0.4, 0.0, 0.8, 0.129], False)]),
    'bottom': ((75, 830, 404, 946), [('sheridan-5328957', [0.35, 0.926, 0.65, 1.0], False), ('schiff-25919660', [0.5, 0.0, 0.9, 0.112], False),
                                     ('sheridan-5328957', [0.083, 0.0, 0.583, 0.123], True), ('warhol-1371884', [0.35, 0.153, 0.65, 0.233], False)]),
}


def main():
    ref = Image.open(REF).convert('L')
    for name, (box, picks) in PICKS.items():
        hgt = 300 if name == 'right' else 120
        tiles = [ref.crop(box)]
        for cname, (u0, v0, u1, v1), flip in picks:
            im = Image.open(CANDIDATES[cname]).convert('L')
            c = im.crop((int(u0 * im.width), int(v0 * im.height), int(u1 * im.width), int(v1 * im.height)))
            tiles.append(ImageOps.mirror(c) if flip else c)
        tiles = [t.resize((max(1, int(t.width * hgt / t.height)), hgt)) for t in tiles]
        sheet = Image.new('L', (sum(t.width for t in tiles) + 8 * len(tiles), hgt), 0)
        x = 0
        for t in tiles:
            sheet.paste(t, (x, 0))
            x += t.width + 8
        sheet.save(os.path.join(HERE, 'sheet_%s.png' % name))
    return 0


if __name__ == '__main__':
    sys.exit(main())
