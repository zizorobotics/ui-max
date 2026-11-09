"""knot.wgsl's stripe angle on the CPU, down one pixel column (x = 249.5, y 40..130: the top lobe), with the piece's
params: prints the stripe coordinate q = beta * ns / TAU per pixel, so an offset can put the stripes where the gif has
them (frame 0: white at y ~55 and ~95 down that column).

python sketches/fourth-wall/549724-striped-knot/measure/beta.py
"""
import os
import json
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
P = {k: v['value'] for k, v in json.load(open(os.path.join(HERE, '..', 'piece.json'), encoding='utf-8'))['params'].items()}


def view(v):
    cs, sn = np.cos(P['spin']), np.sin(P['spin'])
    x, y, z = v[0] * cs - v[1] * sn, v[0] * sn + v[1] * cs, v[2]
    ct, st = np.cos(P['tilt']), np.sin(P['tilt'])
    return np.array([x, y * ct - z * st, y * st + z * ct])


def knot(s):
    return view(np.array([P['ring'] * (np.sin(s) + 2 * np.sin(2 * s)), P['ring'] * (np.cos(s) - 2 * np.cos(2 * s)), -P['hand'] * P['lobe'] * np.sin(3 * s)]))


def tangent(s):
    t = view(np.array([P['ring'] * (np.cos(s) + 4 * np.cos(2 * s)), P['ring'] * (-np.sin(s) + 4 * np.sin(2 * s)), -3 * P['hand'] * P['lobe'] * np.cos(3 * s)]))
    return t / np.linalg.norm(t)


def main():
    S = np.linspace(0, 2 * np.pi, 720, endpoint=False)
    K = np.array([knot(s) for s in S])
    c = np.array([P['cx'], P['cy']])
    for y in range(40, 131, 3):
        p = np.array([249.5, y + 0.5])
        d = np.hypot(*(p - c - K[:, :2]).T)
        cov = d < P['tube']
        if not cov.any():
            print(y, 'background')
            continue
        zf = np.where(cov, K[:, 2] + np.sqrt(np.maximum(P['tube'] ** 2 - d ** 2, 0)), -1e9)
        k = int(np.argmax(zf))
        s = S[k]
        C, T = K[k], tangent(s)
        up = view(np.array([0.0, 0.0, 1.0]))
        e1 = np.cross(T, up)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(T, e1)
        n = np.array([p[0] - c[0], p[1] - c[1], zf[k]]) - C
        n -= n.dot(T) * T
        n /= np.linalg.norm(n)
        beta = np.arctan2(n.dot(e2), n.dot(e1))
        q = (beta - P['twist'] * s) * P['ns'] / (2 * np.pi)
        print(y, 's %.3f' % s, 'beta %.1f deg' % np.degrees(beta), 'q %.3f' % q, 'frac %.3f' % (q % 1))


if __name__ == '__main__':
    main()
