"""Overlay the captured hand's word boxes on the reference and print the layout's band edges.

python sketches/zine-flyer/4083612-chromance-letter/measure/boxes.py
"""
import json
import os

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'demoscene-papers', '4083612-mr-wax-to-rough-19940908-p1-jpg', 'original.jpg')
HAND = os.path.join(ROOT, 'hands', 'chromance-letter.json')


def main():
    im = Image.open(REF).convert('RGB')
    g = np.asarray(im.convert('L'), dtype=np.float32) / 255.0
    h, w = g.shape
    hand = json.load(open(HAND, encoding='utf-8'))
    d = ImageDraw.Draw(im)
    for line in hand['from']['lines']:
        x0, y0, x1, y1 = line['box']
        d.rectangle([x0, y0, x1, y1], outline=(255, 0, 0), width=2)
        for wd in line['words']:
            bx0, by0, bx1, by1 = wd['box']
            d.rectangle([bx0, by0, bx1, by1], outline=(0, 160, 255), width=2)
            d.line([bx0, wd['baseline'], bx1, wd['baseline']], fill=(0, 200, 0), width=2)
    im.resize((w // 2, h // 2), Image.LANCZOS).save(os.path.join(HERE, 'boxes.png'))

    # row means across the full width and across the left / right halves
    rows = g.mean(axis=1)
    left = g[:, :700].mean(axis=1)
    right = g[:, 1000:].mean(axis=1)
    print('rows where the full width is bright (> 0.9):')
    run = None
    for y in range(h):
        b = rows[y] > 0.9
        if b and run is None:
            run = y
        if (not b or y == h - 1) and run is not None:
            if y - run > 6:
                print('  bright', run, y - 1)
            run = None
    print('dark rule rows (row mean < 0.35):', [y for y in range(h) if rows[y] < 0.35][:80])
    for y in range(0, h, 40):
        print(y, round(float(rows[y]), 3), round(float(left[y]), 3), round(float(right[y]), 3))
    cols_top = g[0:360, :].mean(axis=0)
    cols_bot = g[1500:, :].mean(axis=0)
    print('top cols (x, mean over y 0-360):', [(x, round(float(cols_top[x]), 2)) for x in range(820, 940, 4)])
    print('bottom cols (x, mean over y 1500-):', [(x, round(float(cols_bot[x]), 2)) for x in range(700, 820, 4)])


if __name__ == '__main__':
    main()
