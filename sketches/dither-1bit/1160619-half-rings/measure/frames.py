"""Extract the reference gif's own frames (composited) into measure/gif/NNN.png and print timing.

python sketches/dither-1bit/1160619-half-rings/measure/frames.py
"""
import os
import sys
from PIL import Image, ImageSequence

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
SRC = os.path.join(ROOT, 'collection', 'arena', '1-bit-animations', '1160619-tumblr-no20hkr7qe1sn5m9vo1-500-gif', 'original.gif')
OUT = os.path.join(HERE, 'gif')


def main():
    os.makedirs(OUT, exist_ok=True)
    im = Image.open(SRC)
    durs = []
    for k, fr in enumerate(ImageSequence.Iterator(im)):
        durs.append(fr.info.get('duration'))
        fr.convert('L').save(os.path.join(OUT, '%03d.png' % k))
    print('frames', len(durs), 'size', im.size)
    print('durations', sorted(set(durs)), 'total ms', sum(d or 0 for d in durs))


if __name__ == '__main__':
    sys.exit(main())
