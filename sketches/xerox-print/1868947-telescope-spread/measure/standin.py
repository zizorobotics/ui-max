"""Choose the stand-in photographs for arena-1868947 by their light and dark masses.

The zine's own photographs show real people, so they are never copied: stand-ins come from other references in the
collection. What a stand-in can match is the layout of its masses (where the toner is solid, where the page shows),
which is what the comparer's region map and the eye read first. For each box of the spread (the right page, the two
insets), the reference's toner density is blurred to its masses (sigma = 3 % of the box) and sampled on a coarse grid;
each candidate photo is searched over crops (scale, position, mirror) for the crop whose darkness has the highest
correlation with it. Prints the best crops as [u0, v0, u1, v1] (uv of the candidate) with their correlation.
Run: python sketches/xerox-print/1868947-telescope-spread/measure/standin.py
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
X = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox')
D = os.path.join(ROOT, 'collection', 'arena', 'demoscene-papers')
REF = os.path.join(ROOT, 'collection', 'arena', 'effects-dithering-halftone',
                   '1868947-1201-am-27575626-1529966987098403-294019', 'original.jpg')
CANDIDATES = {
    'warhol-1371884': os.path.join(X, '1371884-andy-warhol-self-portrait-1969', 'original.png'),
    'sonia-5328912': os.path.join(X, '5328912-sonia-landy-sheridan-sonia-in-time-1970', 'original.jpg'),
    'sheridan-5328957': os.path.join(X, '5328957-sonia-landy-sheridan-ric-transparency-bl', 'original.jpg'),
    'bearden-1371812': os.path.join(X, '1371812-romare-bearden-the-street-1964', 'original.jpg'),
    'schiff-25919660': os.path.join(X, '25919660-leslie-schiff-seasons-portfolio-with-24', 'original.jpg'),
    'zine-4083612': os.path.join(D, '4083612-mr-wax-to-rough-19940908-p1-jpg', 'original.jpg'),
    'sleeve-4083592': os.path.join(D, '4083592-irresistible-trading-company-diskcover-9', 'original.jpg'),
}
# boxes of the spread [x0, y0, x1, y1] in the reference's px, and the grid each is compared on
BOXES = {'right': ((450, 0, 1080, 1080), (14, 24)), 'top': ((82, 37, 408, 182), (16, 7)), 'bottom': ((75, 830, 404, 946), (16, 6))}


def luma(img):
    a = np.asarray(img.convert('RGB')).astype(np.float64) / 255.0
    return a @ np.array([0.2126, 0.7152, 0.0722])


def masses(lum, grid, sigma_frac=0.03):
    """darkness blurred to its masses, sampled on grid (w, h), standardised"""
    h, w = lum.shape
    im = Image.fromarray((255 * np.clip(1 - lum, 0, 1)).astype(np.uint8))
    im = im.filter(ImageFilter.GaussianBlur(max(1.0, sigma_frac * max(w, h)))).resize(grid, Image.BILINEAR)
    v = np.asarray(im).astype(np.float64).ravel()
    return (v - v.mean()) / (v.std() + 1e-6)


def main():
    ref = luma(Image.open(REF))
    only = sys.argv[1].split(',') if len(sys.argv) > 1 else None          # candidates to search, e.g. warhol-1371884
    boxes = sys.argv[2].split(',') if len(sys.argv) > 2 else list(BOXES)  # which boxes
    scales = (1.0, 0.8, 0.65, 0.5, 0.4, 0.3) if not only else (0.6, 0.5, 0.42, 0.35, 0.3, 0.25, 0.2, 0.16, 0.13)
    steps = 7 if not only else 13
    for name in boxes:
        (x0, y0, x1, y1), grid = BOXES[name]
        target = masses(ref[y0:y1, x0:x1], grid)
        aspect = (x1 - x0) / (y1 - y0)
        results = []
        for cname, path in CANDIDATES.items():
            if only and cname not in only:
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
            # distinct crops: skip one that overlaps a printed one of the same photo by more than half
            if any(c == cname and abs(crop[0] - k[0]) < 0.08 and abs(crop[1] - k[1]) < 0.08 for c, k in seen):
                continue
            seen.append((cname, crop))
            print('  %.3f  %-18s crop %s%s' % (r, cname, [float(v) for v in crop], '  flip x' if flip else ''))
            if len(seen) >= 6:
                break
    return 0


if __name__ == '__main__':
    sys.exit(main())
