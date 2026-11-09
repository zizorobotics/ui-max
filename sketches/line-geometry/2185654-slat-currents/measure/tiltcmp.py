"""Our capture against the gif on the same moments (gif frames 0, 10, ... 90 against renders frame_000..009 when captured
0:100:10): ink share, tilt percentiles at the slat centres, the share of slats leaning > 15 / 30 deg, the share of
'thin' slats (little ink across their axis), and the spatial scale of the tilt field (lag-1 correlation along rows/cols).

python sketches/line-geometry/2185654-slat-currents/measure/tiltcmp.py [step]
"""
import os
import sys
import numpy as np
from PIL import Image
from tilt import tilt_map, X0, Y0, W, H, NC, NR

HERE = os.path.dirname(os.path.abspath(__file__))


def thin_share(ink):
    """share of slats whose cell holds less than 60 % of a resting slat's ink (narrowed or collapsed)"""
    out = []
    for r in range(NR):
        for c in range(NC):
            x0, y0 = int(X0 + W * c + 2), int(Y0 + H * r + 2)
            x1, y1 = int(X0 + W * (c + 1) - 1), int(Y0 + H * (r + 1) - 1)
            out.append(ink[y0:y1, x0:x1].mean())
    out = np.array(out)
    return out


def stats(frames):
    T = np.array([tilt_map(f)[0] for f in frames])
    inside = np.array([thin_share(f) for f in frames])
    lag_c = np.corrcoef(T[:, :, :-1].ravel(), T[:, :, 1:].ravel())[0, 1]
    lag_r = np.corrcoef(T[:, :-1, :].ravel(), T[:, 1:, :].ravel())[0, 1]
    return {
        'ink': round(float(np.mean([f.mean() for f in frames])), 4),
        'tilt p5/p50/p95': [round(float(np.percentile(T, q)), 1) for q in (5, 50, 95)],
        'lean>15/30': [round(float((np.abs(T) > 15).mean()), 3), round(float((np.abs(T) > 30).mean()), 3)],
        'cell interior ink p10/p50/p90': [round(float(np.percentile(inside, q)), 3) for q in (10, 50, 90)],
        'tilt lag-1 corr col/row': [round(float(lag_c), 3), round(float(lag_r), 3)],
    }


def main():
    step = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    g = [1 - np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64) / 255 for k in range(0, 100, step)]
    files = sorted(f for f in os.listdir(os.path.join(HERE, '..', 'renders')) if f.startswith('frame_'))
    o = [1 - np.asarray(Image.open(os.path.join(HERE, '..', 'renders', f)).convert('L')).astype(np.float64) / 255 for f in files]
    for name, fr in (('gif ', g), ('ours', o)):
        print(name, stats(fr))


if __name__ == '__main__':
    main()
