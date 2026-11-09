"""Extract the reference gif's own frames (composited, grey) into measure/gif/NNN.png; print timing and the palette.

python sketches/dither-1bit/205264-grain-screen/measure/frames.py
"""
import os
import sys
import numpy as np
from PIL import Image, ImageSequence

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
SRC = os.path.join(ROOT, 'collection', 'arena', '1-bit-animations', '205264-tumblr-n17rvvdzwl1qzhwpro1-500-gif', 'original.gif')
OUT = os.path.join(HERE, 'gif')


def main():
    os.makedirs(OUT, exist_ok=True)
    im = Image.open(SRC)
    durs = []
    vals = {}
    for k, fr in enumerate(ImageSequence.Iterator(im)):
        durs.append(fr.info.get('duration'))
        g = fr.convert('L')
        g.save(os.path.join(OUT, '%03d.png' % k))
        a = np.asarray(g)
        u, c = np.unique(a, return_counts=True)
        for v, n in zip(u, c):
            vals[int(v)] = vals.get(int(v), 0) + int(n)
    print('frames', len(durs), 'size', im.size, 'loop', im.info.get('loop'))
    print('durations', durs, 'total ms', sum(d or 0 for d in durs))
    tot = sum(vals.values())
    print('values', [(v, round(n / tot, 4)) for v, n in sorted(vals.items())])


if __name__ == '__main__':
    sys.exit(main())
