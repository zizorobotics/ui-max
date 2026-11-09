"""Reference frame beside our frame: a 160 px crop at 3x (top row the gif, bottom row ours), two places.

python sketches/dither-1bit/205264-grain-screen/measure/side.py [frame]
"""
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    k = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    ref = np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k)).convert('L')).astype(np.float64)
    ours = np.asarray(Image.open(os.path.join(HERE, '..', 'renders', 'frame_%03d.png' % k)).convert('L')).astype(np.float64)
    rows = []
    for img in (ref, ours):
        tiles = []
        for (x, y) in ((20, 20), (300, 250)):
            tiles.append(np.kron(img[y:y + 160, x:x + 160], np.ones((3, 3))))
        rows.append(np.concatenate([tiles[0], np.full((480, 10), 128.0), tiles[1]], axis=1))
    out = np.concatenate([rows[0], np.full((10, rows[0].shape[1]), 128.0), rows[1]], axis=0)
    Image.fromarray(out.astype(np.uint8)).save(os.path.join(HERE, 'side.png'))
    # whole frames at half size, side by side
    both = np.concatenate([ref, np.full((500, 8), 128.0), ours], axis=1)
    Image.fromarray(both.astype(np.uint8)).save(os.path.join(HERE, 'side_full.png'))


if __name__ == '__main__':
    main()
