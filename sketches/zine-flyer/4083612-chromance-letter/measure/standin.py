"""Choose the stand-in for the face close-up (top left) of arena-4083612 by its light and dark masses.

The close-up is part of a person's face, so its pixels are never used: the stand-in is a crop of another reference's
photograph whose blurred darkness follows the close-up's (the method of
sketches/xerox-print/1868947-telescope-spread/measure/standin.py, with more candidates). Prints the best crops as
[u0, v0, u1, v1] (uv of the candidate) with their correlation.
Run: python sketches/zine-flyer/4083612-chromance-letter/measure/standin.py
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
X = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox')
D = os.path.join(ROOT, 'collection', 'arena', 'demoscene-papers')
REF = os.path.join(D, '4083612-mr-wax-to-rough-19940908-p1-jpg', 'original.jpg')
CANDIDATES = {
    'warhol-1371884': os.path.join(X, '1371884-andy-warhol-self-portrait-1969', 'original.png'),
    'sonia-5328912': os.path.join(X, '5328912-sonia-landy-sheridan-sonia-in-time-1970', 'original.jpg'),
    'sheridan-5328957': os.path.join(X, '5328957-sonia-landy-sheridan-ric-transparency-bl', 'original.jpg'),
    'bearden-1371812': os.path.join(X, '1371812-romare-bearden-the-street-1964', 'original.jpg'),
    'schiff-25919660': os.path.join(X, '25919660-leslie-schiff-seasons-portfolio-with-24', 'original.jpg'),
    'smith-34106289': os.path.join(X, '34106289-barbara-t-smith-an-awakening-lace-and-fa', 'original.jpg'),
    'smith-34106348': os.path.join(X, '34106348-barbara-t-smith-coffin-coming-out-party', 'original.jpg'),
    'charlesworth-1385328': os.path.join(X, '1385328-sarah-charlesworth-april-21-1978-1978-20', 'original.jpg'),
    'lai-3923764': os.path.join(X, '3923764-maria-lai-via-crucis-di-ulassai-1981', 'original.jpg'),
    'karpow-4083588': os.path.join(D, '4083588-karpow-to-gentleman-19951108-p1-jpg', 'original.jpg'),
    'sceen-4083609': os.path.join(D, '4083609-sceen-postcard-front-jpg', 'original.jpg'),
    'radwar-4083607': os.path.join(D, '4083607-radwar-2000-flyer-p1-jpg', 'original.jpg'),
}
BOXES = {'face': ((0, 0, 888, 514), (18, 10))}


def luma(img):
    a = np.asarray(img.convert('RGB')).astype(np.float64) / 255.0
    return a @ np.array([0.2126, 0.7152, 0.0722])


def masses(lum, grid, sigma_frac=0.03):
    h, w = lum.shape
    im = Image.fromarray((255 * np.clip(1 - lum, 0, 1)).astype(np.uint8))
    im = im.filter(ImageFilter.GaussianBlur(max(1.0, sigma_frac * max(w, h)))).resize(grid, Image.BILINEAR)
    v = np.asarray(im).astype(np.float64).ravel()
    return (v - v.mean()) / (v.std() + 1e-6)


def main():
    ref = luma(Image.open(REF))
    only = sys.argv[1].split(',') if len(sys.argv) > 1 and sys.argv[1] != 'all' else None
    fine = len(sys.argv) > 2
    scales = (1.0, 0.8, 0.65, 0.5, 0.4, 0.3) if not fine else (0.6, 0.5, 0.42, 0.35, 0.3, 0.25, 0.2, 0.16)
    steps = 7 if not fine else 13
    for name, ((x0, y0, x1, y1), grid) in BOXES.items():
        target = masses(ref[y0:y1, x0:x1], grid)
        aspect = (x1 - x0) / (y1 - y0)
        results = []
        for cname, path in CANDIDATES.items():
            if only and cname not in only:
                continue
            if not os.path.exists(path):
                print('  missing', cname)
                continue
            img = Image.open(path)
            if max(img.size) > 900:
                k = 900 / max(img.size)
                img = img.resize((int(img.width * k), int(img.height * k)), Image.BILINEAR)
            L = luma(img)
            H, W = L.shape
            for s in scales:
                ch = s * min(H, W / aspect)
                cw = ch * aspect
                if ch < 40 or cw < 40:
                    continue
                for fy in np.linspace(0, 1, steps):
                    for fx in np.linspace(0, 1, steps):
                        cx0 = fx * (W - cw)
                        cy0 = fy * (H - ch)
                        crop = L[int(cy0):int(cy0 + ch), int(cx0):int(cx0 + cw)]
                        for flip in (False, True):
                            c = crop[:, ::-1] if flip else crop
                            r = float(np.mean(masses(c, grid) * target))
                            results.append((r, cname, [round(cx0 / W, 3), round(cy0 / H, 3), round((cx0 + cw) / W, 3), round((cy0 + ch) / H, 3)], flip))
        results.sort(key=lambda t: -t[0])
        print('==', name, 'box', [x0, y0, x1, y1])
        seen = []
        for r, cname, crop, flip in results:
            if any(c == cname and abs(crop[0] - k[0]) < 0.08 and abs(crop[1] - k[1]) < 0.08 for c, k in seen):
                continue
            seen.append((cname, crop))
            print('  %.3f  %-22s crop %s%s' % (r, cname, [float(v) for v in crop], '  flip x' if flip else ''))
            if len(seen) >= 8:
                break
    return 0


if __name__ == '__main__':
    sys.exit(main())
