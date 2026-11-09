"""piece.json + the recipe block -> recipes/score-diagram/cafe-wall-figure.json, print.wgsl -> its own folder.

python sketches/score-diagram/1205215-cafe-wall-figure/measure/to_recipe.py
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
    doc['name'] = 'cafe-wall-figure'
    doc['systems']['print']['fs'] = 'file:cafe-wall-figure/print.wgsl'
    keys = ['ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'grain', 'region']
    doc['recipe'] = {
        'family': 'score-diagram',
        'vibe': ['op & warp', 'paper & ink'],
        'origin': 'bot-made',
        'by': 'op-warp-1',
        'reference': 'arena-1205215',
        'note': ('A printed journal figure scanned small (296 x 648): two photographs and line art. The cafe-wall illusion is the op '
                 'content and is exact as shape data: five rows of grey tiles on a black ground, every tile edge measured per row '
                 '(the profile across each row crossing between the black and grey tones; alternate rows shifted half a 23.8 px '
                 'tile), 1.8 px dark mortar lines, a skirting and a lit band below, a black frame. The second photograph (a dark '
                 'room with five columns of staggered white bricks and a hand-lettered sign) is shapes too: brick columns and rows '
                 'from the bright-pixel profiles, the sign a white box with stand-in words (too small to read). Both photographs go '
                 'into a layer and one shader (print.wgsl) lays them on the page: a 3-tap soften in display values (0.16) and grain '
                 'that scales with the tone (0.12), so the blacks stay solid as printed and the tiles carry the grain; the line art '
                 'stays crisp outside it (no global blur: it softened the pen lines to 0.41 hardness against 0.66). Mueller-Lyer '
                 'pair: 1.6 px pen lines on measured end points; the blocks: 1.25 px outlines, a seeded stipple of 0.7-1.1 px dots at '
                 '0.42 per px2 (the blocks average 209 against 208), a 3.1 px baseline; italic panel letters in Times on measured '
                 'boxes (they render heavier than the scan). Tone-match the photos by sampling a tile and a black (fills #777777 '
                 'and #010101 gave 118 / 1 against 119 / 0.6). By eye 66: the second photograph is a stand-in beyond its tile pattern.'),
        'verified': '2026-11-08',
        'eye': 66,
        'rounds': 4,
        'derivedFrom': None,
        'capture': {'frames': '0'},
        'metrics': {'overall': round(m['overall'], 3), **{k: round(m[k]['sim'], 3) for k in keys if k in m}},
    }
    rdir = os.path.join(ROOT, 'recipes', 'score-diagram', 'cafe-wall-figure')
    os.makedirs(rdir, exist_ok=True)
    shutil.copyfile(os.path.join(HERE, '..', 'print.wgsl'), os.path.join(rdir, 'print.wgsl'))
    out = os.path.join(ROOT, 'recipes', 'score-diagram', 'cafe-wall-figure.json')
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, indent=1)
    print('wrote', out)


if __name__ == '__main__':
    main()
