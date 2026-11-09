"""piece.json + the recipe block -> recipes/fourth-wall/striped-knot.json, lines.wgsl -> its own folder.

python sketches/fourth-wall/549724-striped-knot/measure/to_recipe.py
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
    doc['name'] = 'striped-knot'
    doc['systems']['lines']['fs'] = 'file:striped-knot/lines.wgsl'
    keys = ['ink', 'cover', 'detail', 'scale', 'motion', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'strokes', 'grain', 'region']
    doc['recipe'] = {
        'family': 'fourth-wall',
        'vibe': ['op & warp', 'noir line'],
        'origin': 'bot-made',
        'by': 'op-warp-2',
        'reference': 'arena-549724',
        'note': ('A trefoil as a thick black tube on black, drawn only by the white stripes on its surface and by the gap it cuts in a '
                 'field of thin horizontal white lines that show again through its loops: occlusion is the whole effect. Two systems: '
                 'the lines (an inline shader: 48 lines 10.52 px apart, 1.3 px, read off the left margin) and system/tube (made for '
                 'this reference), which draws over them. The tube is a sweep of spheres along the knot; under an orthographic view '
                 'its picture is the union of discs round the projected centre line, so one pass asks the knot\'s 720 samples which '
                 'disc covers a pixel and which covering sphere\'s front is nearest the eye (crossings by depth, exact silhouette), '
                 'and the stripes come from that point\'s angle round the tube in a frame riding along the knot. Measured: the knot '
                 'barely moves (silhouette area 88-90k px, its 3-fold angle within 30-31.5 deg over the 20 frames); the stripes roll '
                 'one spacing a loop (2.9 px a frame down the top lobe, seamless); five stripes 72 deg apart (two consecutive ones sit '
                 '1.08 spacings apart down that column), 0.09 of the spacing wide, offset 0.52 to put them where frame 0 has them. '
                 'The classic trefoil (sin t + 2 sin 2t, cos t - 2 cos 2t, -sin 3t) fits the silhouette better than a (2, 3) torus '
                 'knot (IoU 0.73 against 0.69, measure/fit.py: the union of discs fitted to the reference\'s line-free mask by '
                 'coordinate descent); size 65, radius 46.5, centre (249, 278). The tilt of 17 deg brings tube passing behind into the '
                 'lobes\' openings as in the gif; a wobble of 3.4 deg once a loop for the silhouette\'s breathing (it cost layout and '
                 'did not raise motion: set wobble 0 for the steadier score). What differs: the gif\'s knot is more crowded in the '
                 'middle, and compare reads its stripe roll as a pulse (motion 0.53). By eye 66.'),
        'verified': '2026-11-09',
        'eye': 66,
        'rounds': 8,
        'derivedFrom': None,
        'capture': {'frames': '0:20'},
        'metrics': {'overall': round(m['overall'], 3), **{k: round(m[k]['sim'], 3) for k in keys if k in m and isinstance(m[k], dict) and m[k].get('sim') is not None}},
    }
    rdir = os.path.join(ROOT, 'recipes', 'fourth-wall', 'striped-knot')
    os.makedirs(rdir, exist_ok=True)
    shutil.copyfile(os.path.join(HERE, '..', 'lines.wgsl'), os.path.join(rdir, 'lines.wgsl'))
    out = os.path.join(ROOT, 'recipes', 'fourth-wall', 'striped-knot.json')
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, indent=1)
    print('wrote', out)


if __name__ == '__main__':
    main()
