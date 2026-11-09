"""Side by side at 1:1: the reference and our render over the same box, for judging grain and edges by eye.
Run: python sketches/xerox-print/5328999-stretched-plant/measure/side.py x0 y0 x1 y1 name
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PIECE = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(PIECE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '5328999-sonia-landy-sheridan-stretched-plant-2-1', 'original.jpg')


def main():
    x0, y0, x1, y1 = [int(v) for v in sys.argv[1:5]]
    name = sys.argv[5]
    ref = Image.open(REF).convert('RGB').crop((x0, y0, x1, y1))
    ours = Image.open(os.path.join(PIECE, 'renders', 'frame_000.png')).convert('RGB').crop((x0, y0, x1, y1))
    w, h = ref.size
    out = Image.new('RGB', (2 * w + 8, h), (0, 0, 0))
    out.paste(ref, (0, 0))
    out.paste(ours, (w + 8, 0))
    out.save(os.path.join(HERE, 'side_%s.png' % name))
    return 0


if __name__ == '__main__':
    sys.exit(main())
