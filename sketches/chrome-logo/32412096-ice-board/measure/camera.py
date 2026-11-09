"""The camera and the board's frame from the reference's two vanishing points (tile seams and board edges).
Camera at the origin looking down -z, y up (the engine's camera: no roll); the board's tilt carries the roll.
    python sketches/chrome-logo/32412096-ice-board/measure/camera.py
Points are read off measure/grid*.png: the board's edges F-R, L-N (u lines, to VP1) and F-L, R-N (v lines, to VP2),
the 4-way seam junction J.
"""
import json
import numpy as np

W, H = 704, 556
C = np.array([W / 2, H / 2])


def line(p, q):
    p, q = np.array(p, float), np.array(q, float)
    return np.cross(np.append(p, 1), np.append(q, 1))


def meet(l1, l2):
    x = np.cross(l1, l2)
    return x[:2] / x[2]


# board edges (image px), two points each
FR = line((350, 207), (640, 276))      # far-right edge (a u line)
LN = line((2, 357), (122, 556))        # near-left edge (a u line)
FL = line((0, 237), (200, 207))        # far-left edge (a v line)
RN = line((668, 350), (704, 440))      # near-right edge (a v line)
VP1 = meet(FR, LN)
VP2 = meet(FL, RN)
f = np.sqrt(-np.dot(VP1 - C, VP2 - C))
fov = 2 * np.degrees(np.arctan(H / 2 / f))


def ray(px):
    return np.array([(px[0] - C[0]) / f, -(px[1] - C[1]) / f, -1.0])


u = ray(VP1); u /= np.linalg.norm(u)
v = ray(VP2); v /= np.linalg.norm(v)
v = v - np.dot(v, u) * u; v /= np.linalg.norm(v)
n = np.cross(u, v)
if n[1] < 0:                            # the board's up toward the camera's up side
    n = -n
    v = -v
HCAM = 10.0                              # the camera's height over the board (sets the world's scale)


def onboard(px):
    d = ray(px)
    lam = -HCAM / np.dot(n, d)
    P = lam * d
    return P, np.array([np.dot(P, u), np.dot(P, v)])


pts = {
    'J': (440, 458), 'R': tuple(meet(FR, RN)), 'F': tuple(meet(FR, FL)), 'L': tuple(meet(LN, FL)),
    'FR_a': (350, 207), 'LN_a': (2, 357), 'FL_a': (0, 237), 'RN_a': (704, 440),
}
out = {'VP1': VP1.tolist(), 'VP2': VP2.tolist(), 'f': f, 'fov': fov, 'u': u.tolist(), 'v': v.tolist(), 'n': n.tolist()}
print('VP1', VP1.round(1), 'VP2', VP2.round(1), 'f', round(f, 1), 'fov', round(fov, 2))
print('u', u.round(4), 'v', v.round(4), 'n', n.round(4))
for k, p in pts.items():
    P, uv = onboard(p)
    out[k] = {'px': list(map(float, p)), 'P': P.tolist(), 'uv': uv.tolist()}
    print(k, np.round(p, 1), 'uv', uv.round(3))
json.dump(out, open('sketches/chrome-logo/32412096-ice-board/measure/camera.json', 'w'), indent=1)
