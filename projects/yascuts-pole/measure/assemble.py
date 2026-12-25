# From the baked renders to what the page loads (bake.mjs calls this). The page turns the pole live: it needs the
# LIGHT, not frames. Per size:
#   pole-black / -gold / -ivory     the pole wearing one enamel all over, as light, encoded (finish.js): the three passes
#   pole-mask                       red: the pole's cut-out; green: the paint's zone (where the enamel under the camera's
#                                   ray decides the picture: the drum and the collars' lips); blue: the shadow the pole
#                                   throws on its wall, as how much darker the wall is there
#   …-close                         the same for the opening's close-up (the camera zoomed), without the shadow
#   pole-still                      the pole at rest as a finished picture with its cut-out, for a browser without WebGL
# and it prints one line of JSON for bake.mjs: the wall's colour as the page must wear it, the pictures' size, the names.
#
#   python assemble.py <bake folder> <assets folder> <size name> [--format jpeg] [--quality 95] [--shrink 1]
# <bake folder> holds z1/ and z3/, each with e0 e1 e2 cut drum (one anim_000.png in each), and live.json.
#
# The passes' format. They are light under a curve that keeps the darks fine (finish.js), so an ordinary picture
# format carries them; what matters is that COLOUR keeps its full sharpness (a gold bead against a dark groove), so
# the formats that halve it are out. Measured on the 2160 bake (measure/squeeze.py; three passes; how far the
# finished pole moved, in steps of 255, 99.9th percentile / worst pixel):
#     PNG 5.4 MB (exact)      JPEG 95, colour at full size 0.67 MB (15 / 54)      AVIF 95 0.43 MB (16 / 40)
#     WebP 97 0.19 MB (19 / 113: it always halves the colour)
# The mean moves about one step with every one of them: that is the render's dither going, not the picture.
# JPEG is the one every browser reads, and reads fastest (six pictures before a phone can start): the default.
# The mask stays PNG: it is edges, and small. --shrink n: every picture a n-th the size each way, averaged AS LIGHT
# (a phone's set, made from the big bake: cleaner than rendering it small).

import sys, json, os, glob
import numpy as np
from PIL import Image
import live as L

args = sys.argv[1:]
opt = {'--format': 'jpeg', '--quality': '95', '--shrink': '1'}
for k in list(opt):
    if k in args: i = args.index(k); opt[k] = args[i + 1]; del args[i:i + 2]
fmt, quality, shrink = opt['--format'], int(opt['--quality']), int(opt['--shrink'])
bake, assets, name = args
meta = json.load(open(f'{bake}/live.json'))
live, rest, close = meta['live'], meta['rest'], meta['close']
ENAMELS = ('black', 'gold', 'ivory')
os.makedirs(assets, exist_ok=True)
one = lambda z, n: f'{bake}/z{z}/{n}/anim_000.png'
byte = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)

def small(a):
    """a picture a `shrink`-th the size each way: the mean of each block (of light, or of coverage)"""
    if shrink == 1: return a
    h, w = a.shape[0] // shrink * shrink, a.shape[1] // shrink * shrink
    return a[:h, :w].reshape(h // shrink, shrink, w // shrink, shrink, *a.shape[2:]).mean(axis=(1, 3))

EXT = {'png': 'png', 'jpeg': 'jpg', 'webp': 'webp', 'avif': 'avif'}[fmt]
def write_pass(x, stem):
    """a light pass, encoded as finish.js encodes it (x / (1 + x), then the screen's curve), in the format asked for"""
    for old in glob.glob(f'{assets}/{stem}.*'): os.remove(old)                 # the same pass in another format, from an earlier run
    im = Image.fromarray(byte(L.to_srgb(x / (1 + x)))); f = f'{stem}.{EXT}'
    if fmt == 'png': im.save(f'{assets}/{f}', optimize=True)
    elif fmt == 'jpeg': im.save(f'{assets}/{f}', 'JPEG', quality=quality, subsampling=0, optimize=True)
    elif fmt == 'webp': im.save(f'{assets}/{f}', 'WEBP', quality=quality, method=6)
    elif fmt == 'avif': im.save(f'{assets}/{f}', 'AVIF', quality=quality, subsampling='4:4:4', speed=4)
    return f
names = {}

# ---- zoom 1: the passes, the mask with the shadow, the wall's colour, the still ---------------------------------
E = [small(L.light(one(1, f'e{k}'))) for k in range(3)]
cut, drum = small(L.coverage(one(1, 'cut'))), small(L.coverage(one(1, 'drum')))
H, W = cut.shape
zone = L.zone(drum, H)
for k, e in enumerate(ENAMELS): names[e] = write_pass(E[k], f'pole-{e}-{name}')
# the wall as the page will see it: the pole in the enamels' shares (what its wall is lit by, on the whole)
mean = L.picture(E, np.broadcast_to(np.asarray(live['shares']), (H, W, 3)))
b = max(8, round(0.02 * H))
wall = mean[b:3 * b, b:3 * b].reshape(-1, 3).mean(0)                    # far from the pole: a corner
# The shadow: how much darker the wall is than far from the pole, as the screen shows it. A shadow is soft and the
# render's grain is not, so it is smoothed (over wall only: the pole's own dark must not leak into it), differences
# under 2 % are dropped, and only the shadow on the pole's RIGHT is kept (the key's; the side the text is uncovered
# on stays clear), letting go towards the frame's edge.
from scipy import ndimage as ndi
onwall = (cut < 0.03).astype(np.float64)
sig = 0.005 * H
dark = 1 - (mean @ L.LUMA) / (wall @ L.LUMA)
soft = ndi.gaussian_filter(dark * onwall, sig) / np.maximum(ndi.gaussian_filter(onwall, sig), 1e-6)
u = (np.arange(W) + 0.5) / W
step = lambda e0, e1, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - e0) / (e1 - e0), 0, 1))
side = step(0.46, 0.54, u) * step(0.0, 0.1, 1 - u)
shadow = np.clip(soft - 0.02, 0, 1) * side[None, :] * onwall
Image.fromarray(byte(np.dstack([cut, zone.astype(np.float64), shadow]))).save(f'{assets}/pole-mask-{name}.png', optimize=True)
names['mask'] = f'pole-mask-{name}.png'

# the pole at rest, a finished picture with its cut-out
still = L.picture(E, L.weights(L.paint(W, H, live, rest), zone, live['shares']))
Image.fromarray(byte(np.dstack([still, cut]))).save(f'{assets}/pole-still-{name}.png', optimize=True)
names['still'] = f'pole-still-{name}.png'

# ---- the close-up (the opening's zoom): the passes and the mask ---------------------------------------------------
cutc, drumc = small(L.coverage(one(close, 'cut'))), small(L.coverage(one(close, 'drum')))
Image.fromarray(byte(np.dstack([cutc, L.zone(drumc, H, close).astype(np.float64), np.zeros_like(cutc)]))).save(f'{assets}/pole-mask-{name}-close.png', optimize=True)
names['close'] = { e: write_pass(small(L.light(one(close, f'e{k}'))), f'pole-{e}-{name}-close') for k, e in enumerate(ENAMELS) }
names['close']['mask'] = f'pole-mask-{name}-close.png'

size = lambda f: os.path.getsize(f'{assets}/{f}')
whole = sum(size(names[k]) for k in (*ENAMELS, 'mask')); closeup = sum(size(f) for f in names['close'].values())
print(json.dumps({ 'wall': '#%02x%02x%02x' % tuple(int(v) for v in byte(wall)), 'width': W, 'height': H, 'files': names,
                   'bytes': { 'whole': whole, 'close': closeup, 'still': size(names['still']) }, 'shadowMax': float(shadow.max()) }))
