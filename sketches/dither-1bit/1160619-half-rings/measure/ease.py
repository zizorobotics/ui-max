"""Read the turning profile from measure/rings.json: per ring the unwrapped angle over the loop as a share of its total
turn, against a sine ease (1 - cos(pi t)) / 2 and smoothstep. Prints the worst deviation per ring and a few samples.

python sketches/dither-1bit/1160619-half-rings/measure/ease.py
"""
import json
import math
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    d = json.load(open(os.path.join(HERE, 'rings.json')))
    A = np.array(d['angles'])  # frames x rings
    nf, nr = A.shape
    t = np.arange(nf) / nf
    sine = (1 - np.cos(np.pi * t)) / 2
    smooth = t * t * (3 - 2 * t)
    for i in range(nr):
        u = np.degrees(np.unwrap(np.radians(A[:, i])))
        u = u - u[0]
        total = -360.0 * (i + 1)
        s = u / total
        es = np.abs(s - sine).max() * abs(total)
        em = np.abs(s - smooth).max() * abs(total)
        # best phase offset of a sine ease (does the loop start exactly at the aligned frame?)
        print('ring %2d  max err deg: sine %.2f  smoothstep %.2f' % (i, es, em))
    i = 15
    u = np.degrees(np.unwrap(np.radians(A[:, i])))
    u = u - u[0]
    s = u / (-360.0 * (i + 1))
    for k in [0, 1, 2, 5, 10, 20, 37, 50, 60, 70, 75, 80, 90, 100, 113, 130, 140, 145, 148, 149]:
        print('  frame %3d  t %.3f  share %.5f  sine %.5f  smooth %.5f' % (k, t[k], s[k], sine[k], smooth[k]))


if __name__ == '__main__':
    main()
