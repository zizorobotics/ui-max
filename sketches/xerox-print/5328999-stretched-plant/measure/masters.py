"""Masters for the re-print of arena-5328999: each toner plate as the copier's original, softened so the engine
makes every speck again. Reads plate_*.png (written by separate.py: grey, dark = that toner's coverage),
measures where the sheet lies inside the photograph (the black table around it, the dark copy edge at the left),
clears the plates outside the sheet and writes ../master_red.png, ../master_cyan.png, ../master_black.png at half
size with a soft blur (the reference's own grain is gone; forms, bands and lines stay).
Run: python sketches/xerox-print/5328999-stretched-plant/measure/masters.py
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
PIECE = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(PIECE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '5328999-sonia-landy-sheridan-stretched-plant-2-1', 'original.jpg')


def profile(a, axis):
    return a.mean(axis=axis)


def main():
    im = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64) / 255.0
    H, W, _ = im.shape
    luma = im @ np.array([0.2126, 0.7152, 0.0722])
    # edges of the sheet: where the light sheet meets the dark table / the dark copy edge
    top = profile(luma[0:120, 400:1200], 1)
    bot = profile(luma[1900:H, 400:1200], 1)
    left = profile(luma[500:1500, 0:160], 0)
    right = profile(luma[500:1500, 1480:W], 0)
    print('top rows 0..119 :', ' '.join('%d' % round(v * 99) for v in top[:60]))
    print('bottom rows 1900..:', ' '.join('%d' % round(v * 99) for v in bot))
    print('left cols 0..159:', ' '.join('%d' % round(v * 99) for v in left[:120]))
    print('right cols 1480..:', ' '.join('%d' % round(v * 99) for v in right))
    # colours of the frame parts (median sRGB)
    def med(y0, y1, x0, x1):
        c = np.median(im[y0:y1, x0:x1].reshape(-1, 3), axis=0)
        return '#%02x%02x%02x' % tuple(int(round(v * 255)) for v in c)
    print('table top-left', med(0, 8, 200, 1400), ' left band', med(600, 1400, 8, 30), ' bottom strip', med(2040, 2070, 300, 1300))
    print('right fringe cols', [med(700, 1300, x, x + 1) for x in range(1585, 1637, 3)])
    return 0


def write_masters(sheet, scale=0.5, blur=1.2, names=('red', 'cyan', 'black'), inks_file='inks.json', area=True):
    """The plates hold optical density d (Beer-Lambert: T = T_ink^d). A copier prints solid specks over a share a of
    the area (Murray-Davies: R = (1 - a) paper + a ink), so the master must hold a, not d: on the ink's most absorbing
    channel, a = (1 - T_ink^d) / (1 - T_ink). A pale pink haze of density 0.1 is a third of the area in red specks."""
    x0, y0, x1, y1 = sheet
    inks = json.load(open(os.path.join(HERE, inks_file)))
    paper = np.array(inks['paper_lin'])
    out = {}
    dens = {n: np.clip(1.0 - np.asarray(Image.open(os.path.join(HERE, 'plate_%s.png' % n)).convert('L')).astype(np.float64) / 255.0, 0, 1)
            for n in names}
    # grey removed where a pencil wrote on the print: a grey mark is equal density in every dye, so inside the box the
    # shared part (the minimum over the plates) is taken out of each, with a feathered edge; tints of one dye stay
    if len(names) == 3:
        for (a, b_, c, e) in CLEAR:
            H, W = next(iter(dens.values())).shape
            yy, xx = np.mgrid[0:H, 0:W]
            inside = np.minimum.reduce([xx - a, c - xx, yy - b_, e - yy]).astype(np.float64)
            feather = np.clip(inside / 12.0, 0, 1)
            grey = np.minimum.reduce([dens[n] for n in names])
            for n in names:
                dens[n] = np.clip(dens[n] - 1.15 * grey * feather, 0, 1)
    for n in names:
        d = dens[n]
        floor = FLOOR.get(n, 0.0)          # the solve's faint residue (a black where the other two explain it)
        d = np.clip((d - floor) / (1.0 - floor), 0, 1)
        Tk = float(np.min(np.maximum(np.array(inks['%s_lin' % n]), 1e-4) / paper))   # the most absorbing channel
        cov = (1.0 - Tk ** d) / (1.0 - Tk) if area else d     # area for a toner (specks), density for a dye
        print('%-5s T_ink %.4f: density 0.1 -> area %.3f' % (n, Tk, (1 - Tk ** 0.1) / (1 - Tk)))
        m = np.zeros_like(cov)
        m[y0:y1, x0:x1] = 1.0
        cov = cov * m
        if len(names) != 3:
            for (a, b_, c, e) in CLEAR:    # one-ink plates: no grey to separate, the box is left blank
                cov[b_:e, a:c] = 0.0
        img = Image.fromarray((255 * (1 - np.clip(cov, 0, 1))).astype(np.uint8))
        w, h = int(round(img.width * scale)), int(round(img.height * scale))
        img = img.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur))
        img.save(os.path.join(PIECE, 'master_%s.png' % n))
        a = 1 - np.asarray(img).astype(np.float64) / 255
        out[n] = {'mean': round(float(a.mean()), 4), 'p99': round(float(np.percentile(a, 99)), 3)}
    print('masters', json.dumps(out))


FLOOR = {'black': 0.05}
# the pencil signature in the bottom strip (a real person's hand: not copied; its grey is taken out of the plates)
CLEAR = [(1100, 2020, 1600, 2088)]

if __name__ == '__main__':
    if len(sys.argv) == 8 and sys.argv[1] in ('cmy', 'dye'):
        write_masters([int(v) for v in sys.argv[2:6]], scale=float(sys.argv[6]), blur=float(sys.argv[7]),
                      names=('c', 'm', 'y'), inks_file='inks_cmy.json', area=sys.argv[1] == 'cmy')
    elif len(sys.argv) == 7:
        write_masters([int(v) for v in sys.argv[1:5]], scale=float(sys.argv[5]), blur=float(sys.argv[6]))
    elif len(sys.argv) == 5:
        write_masters([int(v) for v in sys.argv[1:5]])
    else:
        sys.exit(main())
