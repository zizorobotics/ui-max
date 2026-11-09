"""Zoom helper (paper-ink-2): upscale a crop of an image (nearest) and/or dump its grey values.

python zoom.py <image> <x0> <y0> <x1> <y1> <scale> <out.png>
python zoom.py <image> <x0> <y0> <x1> <y1> dump
python zoom.py <imageA> <x0> <y0> <x1> <y1> <scale> <out.png> --pair <imageB>   (A above B, same crop)
python zoom.py <image> <x0> <y0> <x1> <y1> <scale> <out.png> --turn <deg> <cx> <cy>   (turn the image back about cx, cy first)
"""
import sys
from PIL import Image
import numpy as np


def load(p):
    im = Image.open(p)
    try:
        im.seek(0)
    except Exception:
        pass
    return im.convert('RGB')


def main():
    a = sys.argv[1:]
    path = a[0]
    x0, y0, x1, y1 = (int(v) for v in a[1:5])
    im = load(path)
    if '--turn' in a:
        k = a.index('--turn')
        deg, cx, cy = float(a[k + 1]), float(a[k + 2]), float(a[k + 3])
        im = im.rotate(deg, resample=Image.BICUBIC, center=(cx, cy), fillcolor=(255, 255, 255))
    c = im.crop((x0, y0, x1, y1))
    if a[5] == 'dump':
        g = np.asarray(c.convert('L'))
        print('      ' + ' '.join(f'{x0 + i:3d}' for i in range(g.shape[1])))
        for j in range(g.shape[0]):
            print(f'{y0 + j:4d}: ' + ' '.join(f'{v:3d}' for v in g[j]))
        return
    s = int(a[5])
    out = a[6]
    if '--pair' in a:
        b = load(a[a.index('--pair') + 1])
        if '--turn' in a:
            b = b.rotate(deg, resample=Image.BICUBIC, center=(cx, cy), fillcolor=(255, 255, 255))
        cb = b.crop((x0, y0, x1, y1))
        w, h = c.size
        canvas = Image.new('RGB', (w * s, h * s * 2 + 4), (255, 0, 0))
        canvas.paste(c.resize((w * s, h * s), Image.NEAREST), (0, 0))
        canvas.paste(cb.resize((w * s, h * s), Image.NEAREST), (0, h * s + 4))
        canvas.save(out)
    else:
        w, h = c.size
        c.resize((w * s, h * s), Image.NEAREST).save(out)
    print('wrote', out)


main()
