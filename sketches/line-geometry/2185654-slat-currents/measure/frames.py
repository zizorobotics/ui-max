"""Extract arena-2185654's own frames (composited, grey) into measure/gif/NNN.png; print timing and the palette.

python sketches/line-geometry/2185654-slat-currents/measure/frames.py
"""
import os
import sys
import numpy as np
from PIL import Image, ImageSequence

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
SRC = os.path.join(ROOT, 'collection', 'arena', 'creative-coding-1529913592', '2185654-tumblr-p5s7feldpq1x77npzo1-500-gif', 'original.gif')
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
    print('durations', sorted(set(durs)), 'total ms', sum(d or 0 for d in durs))
    tot = sum(vals.values())
    top = sorted(vals.items(), key=lambda kv: -kv[1])[:12]
    print('values (top 12 by share)', [(v, round(n / tot, 4)) for v, n in top], 'distinct', len(vals))


if __name__ == '__main__':
    sys.exit(main())
