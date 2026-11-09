"""Source layers for arena-4083612 (Chromance letter paper), taken from the reference under the policy.

- scan_soft.png: the disc heaps and the ear block, the copy's toner blurred out (gaussian sigma SIGMA px) so the
  photograph under the copy comes back as continuous tone; the engine's own toner prints it again (collage tone).
  The face close-up (top left, a person) and the letter window are blanked: never used.
- logo_ink.png: the hand-drawn Chromance logo traced (a threshold of its own pixels inside the white box, the box's
  border left out), black ink on white, the box interior only.
- credit_ink.png, arrow_ink.png: the side credit 'DESIGN BY CHOM' and the letter's closing arrow, traced the same way.
- prints the letter's pen width (ink area over centre-line length) in the window.

python sketches/zine-flyer/4083612-chromance-letter/measure/build.py [sigma]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
PIECE = os.path.abspath(os.path.join(HERE, '..'))
ROOT = os.path.abspath(os.path.join(PIECE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'demoscene-papers', '4083612-mr-wax-to-rough-19940908-p1-jpg', 'original.jpg')

FACE = (0, 0, 889, 524)          # x0, y0, x1, y1: the face close-up block (blanked)
WINDOW = (0, 751, 1755, 1611)    # the letter window with its two rules (blanked; drawn by the piece)
LOGO = (889, 0, 1755, 396)       # the logo box with its border (blanked in the scan)
LOGO_IN = (897, 4, 1747, 381)    # inside the box's border: where the logo ink is traced
CREDIT = (1700, 1334, 1755, 1611)
ARROW = (1540, 1505, 1690, 1580)


def trace(g, box, level=0.55):
    x0, y0, x1, y1 = box
    c = g[y0:y1, x0:x1]
    ink = c < level
    return Image.fromarray(np.where(ink, 0, 255).astype(np.uint8))


def pen_width(g):
    x0, y0, x1, y1 = 10, 760, 1690, 1600
    ink = g[y0:y1, x0:x1] < 0.55
    area = ink.sum()
    try:
        from skimage.morphology import skeletonize
        skel = skeletonize(ink).sum()
        print('pen: ink area %d px, centre line %d px, width %.2f px' % (area, skel, area / max(skel, 1)))
    except Exception as e:  # no skimage: area over half the boundary length
        b = ink ^ np.roll(ink, 1, axis=0) | ink ^ np.roll(ink, 1, axis=1)
        print('pen (no skimage: %s): ink area %d, boundary %d, width ~%.2f px' % (e, area, b.sum(), 2 * area / max(b.sum(), 1)))


def main():
    sigma = float(sys.argv[1]) if len(sys.argv) > 1 else 2.0
    im = Image.open(REF).convert('L')
    g = np.asarray(im, dtype=np.float32) / 255.0
    soft = np.asarray(im.filter(ImageFilter.GaussianBlur(sigma)), dtype=np.float32) / 255.0
    for (x0, y0, x1, y1), v in ((FACE, 0.45), (WINDOW, 1.0), (LOGO, 1.0)):
        soft[y0:y1, x0:x1] = v
    Image.fromarray((np.clip(soft, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(PIECE, 'scan_soft.png'))
    trace(g, LOGO_IN).save(os.path.join(PIECE, 'logo_ink.png'))
    trace(g, CREDIT).save(os.path.join(PIECE, 'credit_ink.png'))
    trace(g, ARROW).save(os.path.join(PIECE, 'arrow_ink.png'))
    pen_width(g)
    # the paper's own white in the window and the toner black of the rules
    win = g[800:1590, 20:1680]
    print('window paper (90th pct) %.3f, ink (2nd pct) %.3f' % (np.percentile(win, 90), np.percentile(win, 2)))
    print('rule rows 751-756 mean %.3f, 1606-1610 mean %.3f' % (g[751:757].mean(), g[1606:1611].mean()))


if __name__ == '__main__':
    main()
