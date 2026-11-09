"""Extract arena-549724's own frames (composited, grey) into measure/gif/NNN.png; print timing and the palette.

python sketches/fourth-wall/549724-striped-knot/measure/frames.py
"""
import os
import sys
import numpy as np
from PIL import Image, ImageSequence

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
SRC = os.path.join(ROOT, 'collection', 'arena', '1-bit-animations', '549724-06-gif', 'original.gif')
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
    top = sorted(vals.items(), key=lambda kv: -kv[1])[:12]
    print('values (top 12 by share)', [(v, round(n / tot, 4)) for v, n in top], 'distinct', len(vals))
    # frame to frame difference and the first frame against the last
    fr = [np.asarray(Image.open(os.path.join(OUT, '%03d.png' % k))).astype(np.float64) / 255 for k in range(len(durs))]
    print('mean |diff| consecutive', [round(float(np.abs(fr[k + 1] - fr[k]).mean()), 4) for k in range(len(fr) - 1)])
    print('last -> first', round(float(np.abs(fr[0] - fr[-1]).mean()), 4))


if __name__ == '__main__':
    sys.exit(main())
