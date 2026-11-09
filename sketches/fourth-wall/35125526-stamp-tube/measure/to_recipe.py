"""piece.json + the recipe block -> recipes/fourth-wall/stamp-tube.json (the template of this piece).

python sketches/fourth-wall/35125526-stamp-tube/measure/to_recipe.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))


def main():
    doc = json.load(open(os.path.join(HERE, '..', 'piece.json'), encoding='utf-8'))
    m = json.load(open(os.path.join(HERE, '..', 'renders', 'metrics.json'), encoding='utf-8'))
    doc.pop('ref', None)
    doc['name'] = 'stamp-tube'
    keys = ['ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'strokes', 'grain', 'region']
    doc['recipe'] = {
        'family': 'fourth-wall',
        'vibe': ['op & warp', 'flat editorial'],
        'origin': 'bot-made',
        'by': 'op-warp-1',
        'reference': 'arena-35125526',
        'note': ('A cursive tube of stacked outlines (an Illustrator blend) in front of a black square and a flat black silhouette '
                 'with ears. The tube is the system/stamp plugin: one outline (an ellipse 44 x 92 with the small chin notch of the '
                 'head it repeats, white with a 3.4 px black edge) pressed every 8 px along a spine of 32 points read off a gridded '
                 'copy of the reference, turned with the spine, tail first so the head end lies on top; the visible slivers are each '
                 "copy's tail-side edge. Depth is faked by scale keys along the spine (0.28 on the thin strip that runs away from the "
                 'eye, 0.6 on the narrow back pass, 1 on the near passes); a second stamp spine is the exit tube in front of the strip. '
                 'Behind: the square (edges measured to 0.25 px) and the silhouette as three fat round-capped strokes where it shows '
                 '(left lobe, bump over the square, bulb at the right) plus two ear dots. Stand-ins: a cartoon face of ellipses and '
                 "pen lines (not the reference's character) and the logo. The piece's build.py writes the document (spines, scale keys). "
                 "Limits: the reference's copies are the head's outline seen in perspective, so on the far passes they show as thick "
                 'black crescents; one flat stamp gives even stripes there. By eye 63.'),
        'verified': '2026-11-08',
        'eye': 63,
        'rounds': 4,
        'derivedFrom': None,
        'capture': {'frames': '0'},
        'metrics': {'overall': round(m['overall'], 3), **{k: round(m[k]['sim'], 3) for k in keys if k in m}},
    }
    out = os.path.join(ROOT, 'recipes', 'fourth-wall', 'stamp-tube.json')
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, indent=1)
    print('wrote', out)


if __name__ == '__main__':
    main()
