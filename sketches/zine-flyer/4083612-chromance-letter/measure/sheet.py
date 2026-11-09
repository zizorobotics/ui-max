"""A contact sheet: the reference's face close-up beside the best stand-in crops (standin.py), each at 444 x 257.

python sketches/zine-flyer/4083612-chromance-letter/measure/sheet.py
"""
import os

from PIL import Image, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
X = os.path.join(ROOT, 'collection', 'arena', 'xerographies-photostat-photocopy-xerox')
D = os.path.join(ROOT, 'collection', 'arena', 'demoscene-papers')
REF = os.path.join(D, '4083612-mr-wax-to-rough-19940908-p1-jpg', 'original.jpg')
SONIA = os.path.join(X, '5328912-sonia-landy-sheridan-sonia-in-time-1970', 'original.jpg')
PICKS = [
    ('sonia eye', SONIA, (0.0, 0.5, 0.25, 0.643), False),
    ('sonia corner', SONIA, (0.8, 0.886, 1.0, 1.0), False),
    ('sceen hair', os.path.join(D, '4083609-sceen-postcard-front-jpg', 'original.jpg'), (0.562, 0.15, 0.812, 0.251), True),
    ('warhol', os.path.join(X, '1371884-andy-warhol-self-portrait-1969', 'original.png'), (0.333, 0.685, 0.533, 0.772), False),
    ('sonia whole', SONIA, (0.0, 0.0, 1.0, 1.0), False),
]
TW, TH = 444, 257


def main():
    tiles = [Image.open(REF).convert('L').crop((0, 0, 888, 514)).resize((TW, TH))]
    for name, path, (u0, v0, u1, v1), flip in PICKS:
        im = Image.open(path).convert('L')
        W, H = im.size
        c = im.crop((int(u0 * W), int(v0 * H), int(u1 * W), int(v1 * H))).resize((TW, TH))
        if flip:
            c = ImageOps.mirror(c)
        tiles.append(c)
    sheet = Image.new('L', (TW * 2 + 10, (TH + 10) * 3), 255)
    for k, t in enumerate(tiles):
        sheet.paste(t, ((k % 2) * (TW + 10), (k // 2) * (TH + 10)))
    sheet.save(os.path.join(HERE, 'standin_sheet.png'))
    # the whole candidate pictures, small, to see what they are
    whole = Image.new('L', (5 * 260, 360), 255)
    for k, (name, path, _, _) in enumerate(PICKS):
        im = Image.open(path).convert('L')
        im.thumbnail((250, 350))
        whole.paste(im, (k * 260, 0))
    whole.save(os.path.join(HERE, 'standin_whole.png'))


if __name__ == '__main__':
    main()
