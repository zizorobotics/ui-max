"""Resample a picture of pixel art at a fractional pitch into its art pixels (1 bit), then re-render it the way the
pixels system draws (document pixel x shows art pixel floor((x + 0.5 - origin) / scale)) and count what differs.

Steps:
1. the grid: pitch and phase per axis from grid.json (tools/pitch.py), or --sx/--sy/--ox/--oy; --exact snaps the pitch
   to size / round(size / pitch) (a whole number of art pixels across the picture, as an upscale makes).
2. each art pixel's value: the luma averaged over the middle of its cell (a box of --core of the pitch, bilinear taps on
   a 3 x 3 lattice inside it), so JPEG ringing at the cell's edges does not decide it; cut at 0.5. Cells whose value
   lies within --doubt of 0.5 are listed as doubtful (they are where a 1 px line was smeared by the resample).
3. the check: the art grid redrawn at the single scale the pixels system takes (--scale, default the mean of the two
   pitches) and origin (--origin), cut against the reference cut at 0.5: pixels that differ, overall.

Writes into --dir: art.png (1 px per art pixel, white = 255), art.npy (uint8 0/1, 1 = white), doubt.png,
rerender.png (the redraw at document size), diff.png (red = we are white where the reference is black, blue = the
opposite), resample.json (the numbers). The art is 1-bit: for a palette picture read the cells' colours with the same
centres (art.npy gives the grid) or extend this script.

usage: python tools/pitch.py --ref arena-<id> --out <piece>/measure
       python tools/resample.py --dir <piece>/measure [--exact] [--core 0.5] [--doubt 0.12] [--scale S] [--origin X Y]
Then draw the cells with a pixels sprite at the measured scale and finish with effect/pixel-upscale (kernel export, the
pitch as scale: [sx, sy]), never post.blur: its linear-light mix brightens every white-on-black edge.

Lifted from sketches/pixel-1bit/4351174-woven-rug/measure/resample.py (pixel-craft-1, 2026-11-09).
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in [HERE, *HERE.parents] if (p / 'collection' / 'manifest.json').exists())


def luma_of(path):
    return np.asarray(Image.open(path).convert('L')).astype(np.float64) / 255.0


def bilinear(L, x, y):
    """L sampled at document coordinates (x, y) (pixel centres at k + 0.5), clamped at the borders."""
    H, W = L.shape
    xc = np.clip(x - 0.5, 0, W - 1)
    yc = np.clip(y - 0.5, 0, H - 1)
    x0 = np.floor(xc).astype(int)
    y0 = np.floor(yc).astype(int)
    x1 = np.minimum(x0 + 1, W - 1)
    y1 = np.minimum(y0 + 1, H - 1)
    fx = xc - x0
    fy = yc - y0
    top = L[y0, x0] * (1 - fx) + L[y0, x1] * fx
    bot = L[y1, x0] * (1 - fx) + L[y1, x1] * fx
    return top * (1 - fy) + bot * fy


def resample(L, sx, sy, ox, oy, nx, ny, core):
    i = np.arange(nx)
    j = np.arange(ny)
    cx = ox + (i + 0.5) * sx
    cy = oy + (j + 0.5) * sy
    acc = np.zeros((ny, nx))
    taps = [-1, 0, 1]
    for ty in taps:
        for tx in taps:
            X = cx[None, :] + tx * core * sx / 3.0
            Y = cy[:, None] + ty * core * sy / 3.0
            acc += bilinear(L, np.broadcast_to(X, (ny, nx)), np.broadcast_to(Y, (ny, nx)))
    return acc / 9.0


def redraw(art, W, H, scale, origin):
    x = np.arange(W)
    y = np.arange(H)
    ax = np.floor((x + 0.5 - origin[0]) / scale).astype(int)
    ay = np.floor((y + 0.5 - origin[1]) / scale).astype(int)
    ny, nx = art.shape
    okx = (ax >= 0) & (ax < nx)
    oky = (ay >= 0) & (ay < ny)
    out = np.ones((H, W), dtype=np.uint8)   # outside the sprite: the white background
    sub = art[np.clip(ay, 0, ny - 1)][:, np.clip(ax, 0, nx - 1)]
    m = oky[:, None] & okx[None, :]
    out[m] = sub[m]
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--dir', required=True, help='folder holding grid.json from tools/pitch.py; receives the outputs')
    ap.add_argument('--exact', action='store_true')
    ap.add_argument('--core', type=float, default=0.5)
    ap.add_argument('--doubt', type=float, default=0.12)
    ap.add_argument('--sx', type=float)
    ap.add_argument('--sy', type=float)
    ap.add_argument('--ox', type=float)
    ap.add_argument('--oy', type=float)
    ap.add_argument('--scale', type=float)
    ap.add_argument('--origin', type=float, nargs=2, default=[0.0, 0.0])
    args = ap.parse_args()

    D = Path(args.dir).resolve()
    g = json.loads((D / 'grid.json').read_text())
    ref = Path(g['ref'])
    L = luma_of(ref if ref.is_absolute() else ROOT / ref)
    H, W = L.shape
    sx = args.sx or g['x']['pitch']
    sy = args.sy or g['y']['pitch']
    ox = args.ox if args.ox is not None else ((g['x']['phase'] + sx / 2) % sx - sx / 2)
    oy = args.oy if args.oy is not None else ((g['y']['phase'] + sy / 2) % sy - sy / 2)
    if args.exact:
        nx_ = round(W / sx)
        ny_ = round(H / sy)
        sx, sy, ox, oy = W / nx_, H / ny_, 0.0, 0.0
    nx = int(round((W - ox) / sx))
    ny = int(round((H - oy) / sy))
    v = resample(L, sx, sy, ox, oy, nx, ny, args.core)
    art = (v >= 0.5).astype(np.uint8)
    doubt = np.abs(v - 0.5) < args.doubt

    np.save(D / 'art.npy', art)
    Image.fromarray(art * 255).save(D / 'art.png')
    Image.fromarray((doubt * 255).astype(np.uint8)).save(D / 'doubt.png')

    scale = args.scale or (sx + sy) / 2.0
    re = redraw(art, W, H, scale, args.origin)
    ref1 = (L >= 0.5).astype(np.uint8)
    differ = re != ref1
    Image.fromarray(re * 255).save(D / 'rerender.png')
    d = np.zeros((H, W, 3), dtype=np.uint8)
    d[..., :] = (ref1 * 200)[..., None]
    d[(re == 1) & (ref1 == 0)] = [255, 0, 0]
    d[(re == 0) & (ref1 == 1)] = [0, 90, 255]
    Image.fromarray(d).save(D / 'diff.png')

    out = {
        'grid': {'sx': sx, 'sy': sy, 'ox': ox, 'oy': oy, 'nx': nx, 'ny': ny},
        'core': args.core, 'white_share': float(art.mean()), 'doubtful_cells': int(doubt.sum()),
        'redraw': {'scale': scale, 'origin': args.origin, 'pixels_differ': int(differ.sum()),
                   'share_differ': float(differ.mean()),
                   'mean_abs_luma_vs_ref': float(np.abs(re.astype(float) - L).mean())},
    }
    print(json.dumps(out, indent=1))
    (D / 'resample.json').write_text(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
