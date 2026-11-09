"""Are arena-205264's lines straight and still underneath the kinks? The time-mean of the 14 frames, its column profile
per horizontal band (contrast that survives the mean, and the band-to-band agreement), and the static line positions
read off the whole-height column profile (line centres = minima of the mean ink profile, sub-pixel by parabola).

python sketches/dither-1bit/205264-grain-screen/measure/static.py
"""
import os
import json
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))


def load(k):
    return np.asarray(Image.open(os.path.join(HERE, 'gif', '%03d.png' % k))).astype(np.float64) / 255.0


def main():
    fr = np.array([load(k) for k in range(14)])
    mean = fr.mean(axis=0)
    Image.fromarray((mean * 255).astype(np.uint8)).save(os.path.join(HERE, 'mean.png'))
    # how still: per pixel, the share of frames that agree with the majority
    b = fr < 0.5
    agree = np.maximum(b.mean(axis=0), 1 - b.mean(axis=0))
    print('pixels where all 14 frames agree', round(float((agree == 1).mean()), 3), ' >= 12 of 14', round(float((agree >= 12 / 14).mean()), 3))
    # agreement map by 50 x 50 blocks
    blocks = agree.reshape(10, 50, 10, 50).mean(axis=(1, 3))
    print('agreement by 50 px block (rows top to bottom):')
    for row in blocks:
        print(' '.join('%.2f' % v for v in row))
    # column profiles per band of 50 rows: correlation with the whole-height profile
    whole = mean.mean(axis=0)
    cors = []
    for k in range(10):
        band = mean[k * 50:(k + 1) * 50].mean(axis=0)
        c = np.corrcoef(band - band.mean(), whole - whole.mean())[0, 1]
        cors.append(round(float(c), 3))
    print('band profile vs whole-height profile, correlation per band:', cors)
    print('whole-height column profile contrast (std)', round(float(whole.std()), 3), ' single frame row std', round(float(fr[0][250].std()), 3))
    # line centres from the whole-height profile: local minima (ink lines are dark)
    p = whole
    cents = []
    for x in range(1, 499):
        if p[x] < p[x - 1] and p[x] <= p[x + 1]:
            y0, y1, y2 = p[x - 1], p[x], p[x + 1]
            den = y0 - 2 * y1 + y2
            off = 0.5 * (y0 - y2) / den if den != 0 else 0.0
            cents.append(round(x + 0.5 + off, 3))  # pixel x covers [x, x+1]: its centre is x + 0.5
    gaps = np.diff(cents)
    print('static line centres', len(cents), 'gap mean', round(float(gaps.mean()), 3), 'p5 / p50 / p95', [round(float(np.percentile(gaps, q)), 2) for q in (5, 50, 95)])
    json.dump({'centres': cents, 'profile': [round(float(v), 4) for v in whole]}, open(os.path.join(HERE, 'static.json'), 'w'))


if __name__ == '__main__':
    main()
