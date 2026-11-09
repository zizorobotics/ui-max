"""Fit the knot's silhouette to arena-549724 on the CPU: the reference's tube mask (mean of the 20 frames, the line field
blurred flat over one spacing; the silhouette barely moves) against the union of discs of radius `tube` round the
projected (2, 3) torus knot, same view() as knot.wgsl; coordinate descent on 1 - IoU. Writes the fitted values to fit.json.

python sketches/fourth-wall/549724-striped-knot/measure/fit.py
"""
import os
import json
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
S = 2   # work at half resolution


def ref_mask():
    f = np.asarray(Image.open(os.path.join(HERE, 'gif', '000.png'))).astype(np.float64) / 255.0
    k11 = np.ones(11) / 11
    b = np.apply_along_axis(lambda c: np.convolve(c, k11, mode='same'), 0, f)
    b = np.apply_along_axis(lambda r: np.convolve(r, np.ones(5) / 5, mode='same'), 1, b)
    m = b < 0.045
    m[:15] = False
    m[-15:] = False
    # the stripes are bright: close their gaps (a closing of 9 px) so the mask is the whole silhouette
    from scipy import ndimage
    m = ndimage.binary_closing(m, structure=np.ones((9, 9)), iterations=1)
    return m[::S, ::S]


KIND = os.environ.get('KNOT', 'torus')


def knot_xy(p, n=360):
    s = np.linspace(0, 2 * np.pi, n, endpoint=False)
    if KIND == 'classic':
        # the classic trefoil: (sin t + 2 sin 2t, cos t - 2 cos 2t, -sin 3t), size `ring`, depth `lobe`
        x = p['ring'] * (np.sin(s) + 2 * np.sin(2 * s))
        y = p['ring'] * (np.cos(s) - 2 * np.cos(2 * s))
        z = -p['hand'] * p['lobe'] * np.sin(3 * s)
    else:
        rho = p['ring'] + p['lobe'] * np.cos(3 * s)
        x, y, z = rho * np.cos(2 * s), rho * np.sin(2 * s), p['hand'] * p['lobe'] * np.sin(3 * s)
    cs, sn = np.cos(p['spin']), np.sin(p['spin'])
    x, y = x * cs - y * sn, x * sn + y * cs
    ct, st = np.cos(p['tilt']), np.sin(p['tilt'])
    y, z = y * ct - z * st, y * st + z * ct
    return x + p['cx'], y + p['cy']


def our_mask(p):
    x, y = knot_xy(p)
    yy, xx = np.mgrid[0:500:S, 0:500:S] + 0.5 * S
    m = np.zeros(xx.shape, bool)
    r2 = p['tube'] ** 2
    for a, b in zip(x, y):
        m |= (xx - a) ** 2 + (yy - b) ** 2 < r2
    return m


def cost(p, R):
    m = our_mask(p)
    inter = (m & R).sum()
    return 1 - inter / (m | R).sum()


def main():
    R = ref_mask()
    print('reference mask area (half res)', int(R.sum()))
    if KIND == 'classic':
        p = {'cx': 249.0, 'cy': 268.0, 'ring': 66.0, 'lobe': 60.0, 'tube': 30.0, 'spin': 0.0, 'tilt': 0.0, 'hand': 1.0}
    else:
        p = {'cx': 249.0, 'cy': 268.0, 'ring': 127.5, 'lobe': 74.5, 'tube': 28.0, 'spin': -np.pi / 2, 'tilt': 0.0, 'hand': 1.0}
    steps = {'cx': 4.0, 'cy': 4.0, 'ring': 8.0, 'lobe': 8.0, 'tube': 3.0, 'spin': 0.05, 'tilt': 0.15}
    c0 = cost(p, R)
    print('start 1 - IoU', round(c0, 4))
    for it in range(5):
        for k in steps:
            for sgn in (1, -1):
                while True:
                    q = dict(p)
                    q[k] += sgn * steps[k]
                    c = cost(q, R)
                    if c < c0 - 1e-5:
                        p, c0 = q, c
                    else:
                        break
            steps[k] *= 0.5
        print('iter', it, '1 - IoU', round(c0, 4), {k: round(v, 3) for k, v in p.items()})
    json.dump(p, open(os.path.join(HERE, 'fit_%s.json' % KIND), 'w'), indent=1)
    m = our_mask(p)
    over = np.zeros(m.shape + (3,), np.uint8)
    over[..., 0] = R * 255
    over[..., 1] = m * 255
    Image.fromarray(over).save(os.path.join(HERE, 'fit_%s.png' % KIND))


if __name__ == '__main__':
    main()
