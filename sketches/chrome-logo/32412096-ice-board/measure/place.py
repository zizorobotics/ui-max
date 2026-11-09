"""The board's frame for the scene and image points read onto the board.
Board space: x along u from the near-right edge (x = 0) to the far-left edge (x = 5), z along -v from the near-left edge
(z = 0) to the far-right edge (z = 5 * 0.875), y up off the board; world = camera.py's camera space / 8 (one u tile = 1).
    python sketches/chrome-logo/32412096-ice-board/measure/place.py
"""
import json
import numpy as np

cam = json.load(open('sketches/chrome-logo/32412096-ice-board/measure/camera.json'))
W, H = 704, 556
f = cam['f']
u, v, n = (np.array(cam[k]) for k in ('u', 'v', 'n'))
HCAM, S = 10.0, 8.0
U0, V0 = -7.11, -0.9            # the near corner N (the seams through J at u 0.89, v -7.90, tiles 8 x 7)
TU, TV = 8.0, 7.0

ex, ey, ez = u, n, -v
hand = float(np.dot(np.cross(ex, ey), ez))
O = (U0 * u + V0 * v - HCAM * n) / S


def ray(px):
    return np.array([(px[0] - W / 2) / f, -(px[1] - H / 2) / f, -1.0])


def board(px, h=0.0):
    """image point → board (x, z) on the plane at height h (board units)"""
    d = ray(px)
    # P = lam d (world /8 scale: camera at 0); (P - O) . ey = h
    lam = (np.dot(O, ey) + h) / np.dot(d, ey)
    P = lam * d
    q = P - O
    return np.array([np.dot(q, ex), np.dot(q, ey), np.dot(q, ez)]), lam


def image(b):
    P = O + b[0] * ex + b[1] * ey + b[2] * ez
    return np.array([W / 2 + f * P[0] / -P[2], H / 2 - f * P[1] / -P[2]])


print('handedness ex x ey . ez =', round(hand, 3))
print('O', O.round(5).tolist())
print('ex', ex.round(5).tolist(), 'ey', ey.round(5).tolist(), 'ez', ez.round(5).tolist())
print('fov', round(cam['fov'], 3), 'tile x 1, z', TV / TU)
pts = {
    'J (corner 1,1)': ((440, 458), 0), 'cube1 base': ((152, 345), 0), 'A left foot': ((222, 338), 0), 'A right foot': ((300, 330), 0),
    'cube2 base': ((385, 358), 0), 'N centre': ((495, 335), 0.2), 'cube3 base': ((596, 333), 0), 'E base': ((588, 290), 0),
    'D centre': ((225, 465), 0.25), 'D stem top-left': ((104, 386), 0.4), 'D bowl right': ((345, 470), 0.4), 'D front': ((240, 540), 0.4),
}
for k, (p, h) in pts.items():
    b, lam = board(p, h)
    print(f'{k:16s} px {p} h {h}: x {b[0]:.3f} z {b[2]:.3f} (dist {np.linalg.norm(lam * ray(p)):.2f})')
for k, b in {'board corners': None}.items():
    pass
for c in ((0, 0, 0), (5, 0, 0), (0, 0, 4.375), (5, 0, 4.375), (1, 0, 0.875)):
    print('board', c, '-> px', image(np.array(c, float)).round(1))
out = {'O': O.tolist(), 'ex': ex.tolist(), 'ey': ey.tolist(), 'ez': ez.tolist(), 'fov': cam['fov'], 'tile': [1, TV / TU]}
json.dump(out, open('sketches/chrome-logo/32412096-ice-board/measure/frame.json', 'w'), indent=1)
