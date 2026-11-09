"""piece.json + the recipe block -> recipes/line-geometry/slat-currents.json, gif.wgsl -> its own folder.

python sketches/line-geometry/2185654-slat-currents/measure/to_recipe.py
"""
import json
import os
import shutil

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))


def main():
    doc = json.load(open(os.path.join(HERE, '..', 'piece.json'), encoding='utf-8'))
    m = json.load(open(os.path.join(HERE, '..', 'renders', 'metrics.json'), encoding='utf-8'))
    doc.pop('ref', None)
    doc.pop('label', None)
    doc['name'] = 'slat-currents'
    doc['systems']['gif']['fs'] = 'file:slat-currents/gif.wgsl'
    keys = ['ink', 'cover', 'detail', 'scale', 'motion', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'strokes', 'grain', 'region']
    doc['recipe'] = {
        'family': 'line-geometry',
        'vibe': ['op & warp'],
        'origin': 'bot-made',
        'by': 'op-warp-2',
        'reference': 'arena-2185654',
        'note': ('Window slats in a wind: a fixed grid of 20 x 50 outlined slats (22.95 x 8.98 px, 1.2 px pens, each inset 0.5 px so '
                 'neighbours\' edges lie side by side) that narrow, flatten, lean and collapse to lines as a hidden field turns them, '
                 'as ONE strokes system of 1000 closed paths with three per-path formulas over i (col = mod(i, 20), row = floor(i / '
                 '20)). Each slat is turned by theta about an axis in the picture plane at angle phi; seen from the front that is '
                 'R(phi) diag(1, cos theta) R(-phi), which a path cannot take (its motion is R S), so it is drawn as the rectangle '
                 'with the same long edge and area: rotate = atan2 of the long edge, scale = [its length factor, |cos theta| / that]. '
                 'theta = a static offset per slat (`base`) plus a swing in place: two noise fields in quadrature per harmonic, one '
                 'and two cycles a loop (`h2`), so the loop is seamless and the field changes in place without travelling. The offset '
                 'matters: cos is even, so a swing about 0 beats at twice the loop (harmonic 2 took the lead, motion 0.64 -> 0.84 with '
                 'the offset). Noise at `f` = 0.005 per px (a tilt correlation length ~25 px, as the gif\'s). The gif\'s five values '
                 'snapped in display values (gif.wgsl, after half-ring-turns). Tuned on statistics against the frames, not on '
                 'positions (measure/tiltcmp.py: ink 0.25, tilt p5 / p95, lean > 15 / 30 deg shares, the tilt field\'s lag-1 '
                 'correlation; motioncmp.py: tilt speed per frame, the harmonics per loop). What differs: the gif\'s slats often lean '
                 'while keeping their height (in-plane turning as a field of its own), where this model ties leaning to flattening; '
                 'and the currents sit elsewhere (per-slat measured harmonics in `per` tables would place them). By eye 60.'),
        'verified': '2026-11-09',
        'eye': 60,
        'rounds': 8,
        'derivedFrom': 'ring-wave',
        'capture': {'frames': '0:100'},
        'metrics': {'overall': round(m['overall'], 3), **{k: round(m[k]['sim'], 3) for k in keys if k in m and isinstance(m[k], dict) and m[k].get('sim') is not None}},
    }
    rdir = os.path.join(ROOT, 'recipes', 'line-geometry', 'slat-currents')
    os.makedirs(rdir, exist_ok=True)
    shutil.copyfile(os.path.join(HERE, '..', 'gif.wgsl'), os.path.join(rdir, 'gif.wgsl'))
    out = os.path.join(ROOT, 'recipes', 'line-geometry', 'slat-currents.json')
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, indent=1)
    print('wrote', out)


if __name__ == '__main__':
    main()
