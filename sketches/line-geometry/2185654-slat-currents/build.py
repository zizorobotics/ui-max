"""Writes piece.json for arena-2185654: 20 x 50 outlined slats (22.95 x 8.98 px, sharing edges at rest; grid read off the
frames' mean profiles, measure/cells.py), each turned by theta about an axis in the picture plane at angle phi. The
projection of that turn is R(phi) diag(1, cos theta) R(-phi); a strokes path takes rotate and scale, so it is drawn as the
rectangle with the same long edge and the same area: rotate = the long edge's angle, scale = [its length factor, |cos
theta| / that]. theta swings in place with one and two cycles a loop (two noise fields in quadrature per harmonic: the
gif's tilt field changes in place, mostly at 1 and 2 cycles a loop, measure/tilt.py); phi is a slow static field.
Then the gif's palette (0, 137, 188, 225, 255) snapped in display values.

python sketches/line-geometry/2185654-slat-currents/build.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
X0, Y0, W, H, NC, NR = 20.5, 25.5, 22.95, 8.98, 20, 50


def formulas():
    X = '(mod(i, %d) * %s * f + 3.7)' % (NC, W)
    Y = '(floor(i / %d) * %s * f + 1.9)' % (NC, H)
    u = ('(noise({X}, {Y}, 1.3) * cos(TAU * phase) + noise({X}, {Y}, 7.9) * sin(TAU * phase)'
         ' + h2 * (noise({X}, {Y}, 13.1) * cos(2 * TAU * phase) + noise({X}, {Y}, 19.7) * sin(2 * TAU * phase)))').format(X=X, Y=Y)
    # a static offset per slat (base): cos is even, so a swing about 0 would beat at twice the loop; about an offset
    # it beats once a loop, as the gif's tilts do (harmonics 1 : 0.46 : 0.16)
    th = '(PI / 180 * (base * noise(%s, %s, 41.3) + turn * %s))' % (X, Y, u)
    ph = '(axis * PI / 180 * noise(%s, %s, 29.3))' % (X, Y)
    c = 'cos(%s)' % th
    a = '(cos({p}) * cos({p}) + {c} * sin({p}) * sin({p}))'.format(p=ph, c=c)   # the long edge's x
    b = '((1 - {c}) * sin({p}) * cos({p}))'.format(p=ph, c=c)                  # the long edge's y
    rotate = '=atan2(%s, %s) * 180 / PI' % (b, a)
    sx = '=sqrt(%s * %s + %s * %s)' % (a, a, b, b)
    sy = '=abs(%s) / max(sqrt(%s * %s + %s * %s), 0.05)' % (c, a, a, b, b)
    return rotate, sx, sy


INSET = 0.5   # neighbours' edges lie side by side, 1 px apart (the mean profiles' 2 px peaks), not on one line


def main():
    old = json.load(open(os.path.join(HERE, 'piece.json'), encoding='utf-8')) if os.path.exists(os.path.join(HERE, 'piece.json')) else None
    paths = []
    for r in range(NR):
        for c in range(NC):
            x0, y0 = round(X0 + W * c + INSET, 3), round(Y0 + H * r + INSET, 3)
            x1, y1 = round(X0 + W * (c + 1) - INSET, 3), round(Y0 + H * (r + 1) - INSET, 3)
            paths.append({"points": [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], "closed": True})
    rotate, sx, sy = formulas()
    doc = {
        "name": "2185654-slat-currents",
        "ref": "arena-2185654",
        "label": "a slat turned about an axis in the picture plane, drawn as rotate + scale from one projection (long edge, area): 1000 slats, three formulas",
        "width": 500, "height": 500, "fps": 25, "loop": 100, "seed": 1,
        "params": {
            "turn": {"value": 80, "min": 0, "max": 180, "step": 0.5},
            "base": {"value": 50, "min": 0, "max": 180, "step": 0.5},
            "axis": {"value": 50, "min": 0, "max": 90, "step": 0.5},
            "f": {"value": 0.0143, "min": 0.001, "max": 0.1, "step": 0.0001},
            "h2": {"value": 0.6, "min": 0, "max": 2, "step": 0.01},
            "pen": {"value": 2.1, "min": 0.5, "max": 4, "step": 0.05},
            "snap": {"value": 1, "min": 0, "max": 1, "step": 0.01},
        },
        "background": "#ffffff",
        "systems": {
            "slats": {
                "type": "strokes",
                "paths": paths,
                "each": {"rotate": rotate, "scale": [sx, sy]},
                "width": "$pen", "cap": "butt", "join": "miter", "color": "#000000", "blend": "alpha", "gamma": "srgb",
                "into": "ink",
            },
            "frame": {
                "type": "strokes",
                "paths": [{"points": [[0.5, 0.5], [499.5, 0.5], [499.5, 499.5], [0.5, 499.5]], "closed": True}],
                "width": 1, "cap": "butt", "join": "miter", "color": "#000000", "blend": "alpha", "gamma": "srgb",
                "into": "ink",
            },
            "gif": {"type": "shader", "fs": "file:gif.wgsl", "inputs": {"ink": "@ink"}, "params": {"snap": "$snap"}, "blend": "opaque"},
        },
        "display": {"flat": True, "dither": 0},
        "derivedFrom": {"name": "ring-wave", "edits": ["one strokes system of 1000 closed paths, per-path rotate and scale formulas over i (col = mod(i, 20), row = floor(i / 20))", "half-ring-turns' gif-palette snap with this gif's five values"]},
        "source": ["reference: the grid (20 x 50 slats, 22.95 x 8.98 px from x 20.5, y 25.5) read off the frames' mean profiles"],
        "note": "op & warp / process: window slats. A fixed grid of identical outlined slats (20 x 50, 22.95 x 8.98 px, sharing edges at rest), each turned by theta about an axis in the picture plane at angle phi; seen from the front, the turn squashes the slat across its axis (R(phi) diag(1, cos theta) R(-phi)), so a slat narrows, flattens, leans and at 90 deg collapses to a line along its axis. Strokes paths take rotate and scale, so each slat is drawn as the rectangle with the same long edge and area. theta = a static offset per slat (base) plus a swing in place (two noise fields in quadrature at one and two cycles a loop: the gif's tilt field changes in place, it does not travel); the offset matters, since cos is even and a swing about 0 beats at twice the loop. phi is a slow static field. Pens 1.2 px, each slat inset 0.5 px so neighbours' edges lie side by side as in the gif. The gif's export: its five values (0, 137, 188, 225, 255) snapped in display values. Tuned on statistics against the frames (measure/tiltcmp.py, motioncmp.py: ink, tilt percentiles, lean shares, the tilt field's lag-1 correlation, tilt speed and harmonics), not on positions: the currents sit in other places. Refuses: perspective, shading, any tone the gif lacks.",
    }
    if old:   # keep the tuned values
        for k, p in old.get('params', {}).items():
            if k in doc['params']:
                doc['params'][k]['value'] = p['value']
    with open(os.path.join(HERE, 'piece.json'), 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, indent=1)
    print('wrote piece.json', len(paths), 'slats; rotate formula', len(rotate), 'chars')


if __name__ == '__main__':
    main()
