"""Measure a fractional pixel-art pitch and phase off a resampled picture (pixelgrid.py reads integer grids only).

How: every row (and column) of the luma is cut at 0.5; each crossing is placed at sub-pixel precision by linear
interpolation between the two pixels it falls between. Art-pixel boundaries sit at phase + k * pitch, so the crossings
are periodic with the pitch: a Rayleigh periodogram R(p) = |sum exp(2 pi i e / p)| / N over candidate pitches finds it
(R = 1 when every crossing sits on the comb), and the angle of the winning sum gives the phase. Coarse scan, then fine.

Document coordinates: pixel x covers [x, x + 1), its centre is x + 0.5 (the pixels system's convention, where the art
pixel under document pixel x is floor((x + 0.5 - origin) / scale)).

usage: python pitch.py [--ref arena-<id> | path] [--lo 2.5] [--hi 3.0] [--out DIR]
  -> prints pitch and phase per axis, writes DIR/grid.json (DIR defaults to this folder; --ref to arena-4351174)
  Search a range that holds the pitch but not its double or half (the periodogram also peaks at multiples).
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / 'collection' / 'manifest.json').exists())
REF = ROOT / 'collection/arena/1-bit-pixel-art/4351174-by-hermippe-pixelart/original.jpg'


def resolve_ref(ref):
    """an arena id (looked up in collection/manifest.json) or an image path"""
    if ref.startswith('arena-'):
        items = json.loads((ROOT / 'collection' / 'manifest.json').read_text(encoding='utf-8'))['items']
        it = next(i for i in items if i['id'] == ref)
        return ROOT / it['dir'] / it['file']
    return Path(ref).resolve()


def luma_of(path):
    a = np.asarray(Image.open(path).convert('L')).astype(np.float64) / 255.0
    return a


def crossings(L):
    """Sub-pixel x positions (document coords) where each row crosses 0.5, and the edge contrast as weight."""
    a = L[:, :-1] - 0.5
    b = L[:, 1:] - 0.5
    hit = (a * b) < 0
    ys, xs = np.nonzero(hit)
    la = L[ys, xs]
    lb = L[ys, xs + 1]
    t = (0.5 - la) / (lb - la)
    pos = xs + 0.5 + t          # pixel centres are at x + 0.5
    w = np.abs(lb - la)
    return pos, w, ys


def periodogram(pos, w, pitches):
    out = np.empty(len(pitches))
    wsum = w.sum()
    for i, p in enumerate(pitches):
        ang = 2.0 * np.pi * pos / p
        out[i] = np.hypot((w * np.cos(ang)).sum(), (w * np.sin(ang)).sum()) / wsum
    return out


def fit_axis(pos, w, lo, hi):
    coarse = np.arange(lo, hi, 0.001)
    r = periodogram(pos, w, coarse)
    p0 = coarse[int(np.argmax(r))]
    fine = np.arange(p0 - 0.002, p0 + 0.002, 0.00002)
    rf = periodogram(pos, w, fine)
    p = fine[int(np.argmax(rf))]
    ang = 2.0 * np.pi * pos / p
    z = (w * np.exp(1j * ang)).sum()
    phase = (np.angle(z) / (2.0 * np.pi) * p) % p
    # the second-best peak away from p (an alias check)
    mask = np.abs(coarse - p0) > 0.05
    second = float(r[mask].max()) if mask.any() else 0.0
    # residuals: distance of each crossing to the nearest comb tooth
    res = (pos - phase + p / 2) % p - p / 2
    return {
        'pitch': float(p), 'phase': float(phase), 'R': float(rf.max()), 'second_R': second,
        'residual_median': float(np.median(np.abs(res))), 'residual_p90': float(np.percentile(np.abs(res), 90)),
        'crossings': int(len(pos)),
    }


def frac_hist(pos):
    """Where crossings fall inside a document pixel: piled at 0 (pixel borders) means a nearest upscale."""
    f = (pos % 1.0)
    h, _ = np.histogram(f, bins=10, range=(0, 1))
    return (h / h.sum()).round(3).tolist()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--lo', type=float, default=2.5)
    ap.add_argument('--hi', type=float, default=3.0)
    ap.add_argument('--ref', default=str(REF))
    ap.add_argument('--out', default=str(HERE))
    args = ap.parse_args()
    ref = resolve_ref(args.ref)
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    L = luma_of(ref)
    H, W = L.shape
    px, wx, _ = crossings(L)
    py, wy, _ = crossings(L.T)
    fx = fit_axis(px, wx, args.lo, args.hi)
    fy = fit_axis(py, wy, args.lo, args.hi)
    fx['frac_hist'] = frac_hist(px)
    fy['frac_hist'] = frac_hist(py)
    out = {'ref': str(ref.relative_to(ROOT)).replace('\\', '/'), 'size': [W, H], 'x': fx, 'y': fy,
           'art_size_full': [W / fx['pitch'], H / fy['pitch']]}
    print(json.dumps(out, indent=1))
    (out_dir / 'grid.json').write_text(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
