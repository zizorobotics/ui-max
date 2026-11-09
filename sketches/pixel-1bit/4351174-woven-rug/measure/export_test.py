"""A second model of the reference's softening: the artist exports the art at a whole scale k (nearest, k x k per art
pixel), then the site shrinks the export to 1080 x 1200 with an antialiasing filter (Pillow's resize: the kernel
stretched by the shrink). Against the reference: mean absolute error overall and on edges, the 10-90 % edge rise
(tools/metrics.py edges()), compared with the direct bicubic upscale (keys.json).

usage: python export_test.py
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
REF = ROOT / 'collection/arena/1-bit-pixel-art/4351174-by-hermippe-pixelart/original.jpg'
sys.path.insert(0, str(ROOT / 'tools'))
import metrics  # noqa: E402


def main():
    L = np.asarray(Image.open(REF).convert('L')).astype(np.float64) / 255.0
    H, W = L.shape
    art = Image.fromarray((np.load(HERE / 'art.npy') * 255).astype(np.uint8))
    nx, ny = art.size
    b = L >= 0.5
    edge = np.zeros_like(b)
    edge[:, 1:] |= b[:, 1:] != b[:, :-1]
    edge[1:, :] |= b[1:, :] != b[:-1, :]
    res = {}
    for k in (3, 4, 5, 6, 8, 10):
        big = art.resize((nx * k, ny * k), Image.NEAREST)
        for nm, f in (('bilinear', Image.BILINEAR), ('bicubic', Image.BICUBIC), ('lanczos', Image.LANCZOS)):
            img = np.asarray(big.resize((W, H), f)).astype(np.float64) / 255.0
            e = metrics.edges(np.repeat(img[..., None], 3, axis=2).astype(np.float32))
            res[f'x{k}_{nm}'] = {'mae': round(float(np.abs(img - L).mean()), 5),
                                 'mae_edges': round(float(np.abs(img - L)[edge].mean()), 4),
                                 'mean': round(float(img.mean()), 4), 'edge_width': e.get('width_px'), 'hardness': e.get('hardness')}
    # the limit of a large export: each cell's exact area under a tent of radius r document px (the plugin's "export")
    def T(u):
        x = np.clip(u, -1, 1)
        return np.where(x < 0, 0.5 * (1 + x) ** 2, 1 - 0.5 * (1 - x) ** 2)

    def M(n_out, n_in, r):
        s = n_out / n_in
        c = np.arange(n_out) + 0.5
        lo = np.arange(n_in) * s
        return T((lo[None, :] + s - c[:, None]) / r) - T((lo[None, :] - c[:, None]) / r)

    a = np.load(HERE / 'art.npy').astype(np.float64)
    for r in (0.8, 0.9, 1.0, 1.1, 1.2):
        img = np.clip(M(H, ny, r) @ a @ M(W, nx, r).T, 0, 1)
        e = metrics.edges(np.repeat(img[..., None], 3, axis=2).astype(np.float32))
        res[f'export_r{r}'] = {'mae': round(float(np.abs(img - L).mean()), 5),
                               'mae_edges': round(float(np.abs(img - L)[edge].mean()), 4),
                               'mean': round(float(img.mean()), 4), 'edge_width': e.get('width_px'), 'hardness': e.get('hardness')}
    best = sorted(res.items(), key=lambda kv: kv[1]['mae'])[:8]
    print(json.dumps(dict(best), indent=1))
    (HERE / 'export.json').write_text(json.dumps(res, indent=1))


if __name__ == '__main__':
    main()
