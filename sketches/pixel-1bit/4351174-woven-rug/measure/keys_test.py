"""The plugin's resample (Keys cubic in display values, separable, per-axis pitch) of the art grid at several sharpness
values a, and the tent, each against the reference: mean absolute error overall and on edge pixels, and the 10-90 %
edge rise measured the way tools/metrics.py does (its edges() on the image).

usage: python keys_test.py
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


def keys(t, a):
    x = np.abs(t)
    return np.where(x < 1, ((a + 2) * x - (a + 3)) * x * x + 1, np.where(x < 2, a * (((x - 5) * x + 8) * x - 4), 0.0))


def weights(n_out, n_in, a, kernel):
    s = n_out / n_in
    u = (np.arange(n_out) + 0.5) / s - 0.5
    b = np.floor(u).astype(int)
    f = u - b
    taps = np.stack([b - 1, b, b + 1, b + 2], axis=1)
    d = np.stack([f + 1, f, f - 1, f - 2], axis=1)
    w = np.maximum(0, 1 - np.abs(d)) if kernel == 'linear' else keys(d, a)
    w = w / w.sum(axis=1, keepdims=True)
    M = np.zeros((n_out, n_in))
    for k in range(4):
        np.add.at(M, (np.arange(n_out), np.clip(taps[:, k], 0, n_in - 1)), w[:, k])
    return M


def main():
    L = np.asarray(Image.open(REF).convert('L')).astype(np.float64) / 255.0
    H, W = L.shape
    art = np.load(HERE / 'art.npy').astype(np.float64)
    ny, nx = art.shape
    b = L >= 0.5
    edge = np.zeros_like(b)
    edge[:, 1:] |= b[:, 1:] != b[:, :-1]
    edge[1:, :] |= b[1:, :] != b[:-1, :]
    try:
        import metrics
        edges_fn = getattr(metrics, 'edges', None)
    except Exception:
        edges_fn = None
    res = {}

    def score(name, img):
        r = {'mae': round(float(np.abs(img - L).mean()), 5), 'mae_edges': round(float(np.abs(img - L)[edge].mean()), 4),
             'mean': round(float(img.mean()), 4)}
        if edges_fn:
            try:
                e = edges_fn(np.repeat(img[..., None], 3, axis=2).astype(np.float32))
                r['edge_width'] = e.get('width_px')
                r['hardness'] = e.get('hardness')
            except Exception as ex:
                r['edge_err'] = str(ex)[:80]
        res[name] = r

    if edges_fn:
        try:
            e = edges_fn(np.repeat(L[..., None], 3, axis=2).astype(np.float32))
            res['ref'] = {'edge_width': e.get('width_px'), 'hardness': e.get('hardness')}
        except Exception as ex:
            res['ref'] = {'edge_err': str(ex)[:80]}
    for a in (-0.5, -0.75, -1.0):
        Mx = weights(W, nx, a, 'cubic')
        My = weights(H, ny, a, 'cubic')
        img = np.clip(My @ art @ Mx.T, 0, 1)
        score(f'keys_{a}', img)
    Mx = weights(W, nx, 0, 'linear')
    My = weights(H, ny, 0, 'linear')
    score('tent', np.clip(My @ art @ Mx.T, 0, 1))
    print(json.dumps(res, indent=1))
    (HERE / 'keys.json').write_text(json.dumps(res, indent=1))


if __name__ == '__main__':
    main()
