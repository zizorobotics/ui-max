"""The gif's frame k beside ours (full frames), for the by-eye score.

python sketches/line-geometry/2185654-slat-currents/measure/side.py [k]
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
    both = np.concatenate([ref, np.full((500, 10), 128.0), ours], axis=1)
    Image.fromarray(both.astype(np.uint8)).save(os.path.join(HERE, 'side_%03d.png' % k))


if __name__ == '__main__':
    main()
