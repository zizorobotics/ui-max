"""Which softening made the reference? The art grid (art.npy) upscaled to 1080 x 1200 by candidate processes, each
compared with the reference's luma (display values 0..1): mean absolute error, mean luma, and the error on edge pixels.

Candidates: nearest (what the pixels system draws), the nearest redraw blurred by a gaussian in display values or in
linear light (post.blur works in linear light), and PIL's resamplers straight from the art (bilinear, bicubic, lanczos).

usage: python soften_test.py
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
REF = ROOT / 'collection/arena/1-bit-pixel-art/4351174-by-hermippe-pixelart/original.jpg'


def to_lin(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def to_srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def gauss(a, sigma):
    if sigma <= 0:
        return a
    r = int(np.ceil(3 * sigma))
    x = np.arange(-r, r + 1)
    k = np.exp(-0.5 * (x / sigma) ** 2)
    k /= k.sum()
    p = np.pad(a, r, mode='edge')
    t = sum(k[i] * p[:, i:i + a.shape[1]] for i in range(len(k)))     # (H + 2r) x W
    return sum(k[i] * t[i:i + a.shape[0], :] for i in range(len(k)))


def main():
    L = np.asarray(Image.open(REF).convert('L')).astype(np.float64) / 255.0
    H, W = L.shape
    near = np.asarray(Image.open(HERE / 'rerender.png').convert('L')).astype(np.float64) / 255.0
    edge = np.zeros_like(L, dtype=bool)
    b = L >= 0.5
    edge[:, 1:] |= b[:, 1:] != b[:, :-1]
    edge[1:, :] |= b[1:, :] != b[:-1, :]
    for _ in range(1):
        e2 = edge.copy()
        e2[:, 1:] |= edge[:, :-1]
        e2[:, :-1] |= edge[:, 1:]
        e2[1:, :] |= edge[:-1, :]
        e2[:-1, :] |= edge[1:, :]
        edge = e2
    res = {'ref_mean': float(L.mean()), 'edge_share': float(edge.mean())}

    def score(name, img):
        res[name] = {'mae': round(float(np.abs(img - L).mean()), 5), 'mae_edges': round(float(np.abs(img - L)[edge].mean()), 4),
                     'mean': round(float(img.mean()), 4)}

    score('nearest', near)
    for s in (0.4, 0.5, 0.6, 0.7, 0.8):
        score(f'display_gauss_{s}', gauss(near, s))
        score(f'linear_gauss_{s}', to_srgb(gauss(to_lin(near), s)))
    art = Image.fromarray((np.load(HERE / 'art.npy') * 255).astype(np.uint8))
    for nm, f in (('bilinear', Image.BILINEAR), ('bicubic', Image.BICUBIC), ('lanczos', Image.LANCZOS)):
        score(f'pil_{nm}', np.asarray(art.resize((W, H), f)).astype(np.float64) / 255.0)
    print(json.dumps(res, indent=1))
    (HERE / 'soften.json').write_text(json.dumps(res, indent=1))


if __name__ == '__main__':
    main()
