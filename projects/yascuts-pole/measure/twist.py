# Which way does the film say the pole moves: round, or up?
#
# A helix on a smooth cylinder makes the same picture turning as it does sliding along the axis, so an edge of a stripe
# says nothing about which of the two is happening. What decides it for the eye is the CORNERS in the picture, the
# places with structure both ways, because a corner's motion can be read without doubt:
#   a stitch's end, a rivet                 goes the way the surface goes: sideways (the pole turns)
#   a stripe meeting the pole's outline     can only run along the outline: up
#   a stripe crossing a highlight's edge    can only run along that edge: up (a lamp's hard edge is a rail)
# This measures them. For each pair of following frames: the motion at every pixel by least squares over a small
# window (Lucas and Kanade), kept only where the window holds a corner (both eigenvalues of its structure tensor
# large), weighted by the corner's strength. The answer is the share of that motion that is sideways.
# It is a count of the evidence in the picture, not a model of an eye: the eye is still the judge.
#
# The method follows about two pixels a frame. Where the picture moves faster (the opening close-up), measure it
# smaller: --shrink 6 reads the frames at a sixth of their size.
#
#   python twist.py <frames dir> <first frame> <pairs> [--size WxH] [--shrink n] [--name label] [--map out.png]

import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

args = sys.argv[1:]
opt = {}
for k in ('--size', '--name', '--map', '--shrink', '--files'):
    if k in args:
        i = args.index(k); opt[k] = args[i + 1]; del args[i:i + 2]
folder, first, pairs = args[0], int(args[1]), int(args[2])
size = tuple(int(v) for v in opt['--size'].split('x')) if '--size' in opt else None
shrink = int(opt.get('--shrink', 1))
files = opt.get('--files', 'anim_{:03d}.png')     # how the frames are named (a page's film from frames.mjs: f{:04d}.png)

def luma(n):
    im = Image.open(f'{folder}/{files.format(n)}').convert('RGB')
    if size and im.size != size: im = im.resize(size, Image.LANCZOS)
    if shrink > 1: im = im.resize((im.size[0] // shrink, im.size[1] // shrink), Image.BOX)
    a = np.asarray(im, np.float32) / 255.0
    return ndi.gaussian_filter(a @ np.array([0.2126, 0.7152, 0.0722], np.float32), 1.5)   # the screen's values, as seen

WIN = 3.0          # the window (sigma, pixels): about the size of a stitch
sumH = sumV = 0.0; nCorner = 0; acc = None
for p in range(pairs):
    a, b = luma(first + p), luma(first + p + 1)
    m = (a + b) / 2
    Ix = ndi.sobel(m, axis=1) / 8; Iy = ndi.sobel(m, axis=0) / 8; It = b - a
    g = lambda v: ndi.gaussian_filter(v, WIN)
    Jxx, Jxy, Jyy = g(Ix * Ix), g(Ix * Iy), g(Iy * Iy)
    bx, by = -g(Ix * It), -g(Iy * It)
    det = Jxx * Jyy - Jxy * Jxy; tr = Jxx + Jyy
    lmin = tr / 2 - np.sqrt(np.maximum(tr * tr / 4 - det, 0))          # the weaker of the two directions
    ok = lmin > 2e-5                                                   # a corner: structure both ways
    vx = np.where(ok, (Jyy * bx - Jxy * by) / np.maximum(det, 1e-12), 0)
    vy = np.where(ok, (-Jxy * bx + Jxx * by) / np.maximum(det, 1e-12), 0)
    sp = np.hypot(vx, vy); ok &= (sp > 0.1) & (sp < 4)                 # moving, and within what the method can follow
    w = np.where(ok, lmin, 0)
    sumH += float((w * np.abs(vx)).sum()); sumV += float((w * np.abs(vy)).sum()); nCorner += int(ok.sum())
    if acc is None: acc = np.zeros(a.shape + (3,), np.float32)
    acc[..., 0] += w * np.abs(vy); acc[..., 1] += w * np.abs(vx); acc[..., 2] += 0

share = sumH / max(sumH + sumV, 1e-12)
print(f"{opt.get('--name', folder)}: sideways {100 * share:.0f} %, up {100 * (1 - share):.0f} %  "
      f"(corner weight {1e3 * (sumH + sumV) / pairs:.2f}, {nCorner // pairs} corner pixels a pair)")
if '--map' in opt:   # where the evidence is: green sideways, red up, over the dimmed frame
    base = luma(first)[..., None] * 0.35
    k = acc / max(np.percentile(acc[acc > 0], 99) if (acc > 0).any() else 1, 1e-9)
    Image.fromarray((np.clip(base + k, 0, 1) * 255).astype(np.uint8)).save(opt['--map'])
