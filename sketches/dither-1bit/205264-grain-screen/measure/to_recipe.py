"""piece.json + the recipe block -> recipes/dither-1bit/grain-screen.json, screen.wgsl -> its own folder.

python sketches/dither-1bit/205264-grain-screen/measure/to_recipe.py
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
    doc['name'] = 'grain-screen'
    doc['systems']['screen']['fs'] = 'file:grain-screen/screen.wgsl'
    keys = ['ink', 'cover', 'detail', 'scale', 'motion', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'strokes', 'grain', 'region']
    doc['recipe'] = {
        'family': 'dither-1bit',
        'vibe': ['op & warp', '1-bit & stipple'],
        'origin': 'bot-made',
        'by': 'op-warp-2',
        'reference': 'arena-205264',
        'note': ('A square of ~165 fine vertical black lines on white (3.03 px apart, black 0.58 of each period) that bend, lean, pinch '
                 'and spread like wood grain while the field ripples: ONE shader system, no strokes. The lines are the level sets of '
                 'phase = (x + push(x, y, t) + slide) / period, black where fract(phase) < duty, so every line stays continuous however '
                 'hard it is pushed, pinches where the push changes along x and folds into merges and eyes where it falls faster than '
                 '1 px per px. Coverage: the distance to the band edge in phase units over the phase gradient (dpdx / dpdy), times '
                 '`sharp` (4: a quarter-pixel ramp; the gif\'s edges are 0.8 px), then the gif\'s palette snap in display values '
                 '(black 5, white, six greys 37 apart: half-ring-turns\' gif.wgsl idea). The push: a broad fbm3 (amp1 6 px, fx1 0.012, '
                 'fy1 0.006: scales ~80 px across and ~170 px down, the broad lean) plus a fine fbm3 (amp2 1 px) opened by a slow mask '
                 '(`gate`, `fmask`; raise amp2 and the gate for separate patches of kinks). Motion: the field drifts down `vy` px a loop '
                 '(42: ~3 px a frame in the gif), wanders a little on a closed path in noise space, and the screen slides `slide` whole '
                 'periods a loop. Measure first: the base period and duty by demodulating the frames (the analytic signal of each '
                 'row around the carrier), then tune on texture statistics (measure/stats.py: ink, black runs per row, run lengths, '
                 'the share of the picture leaning > 10 / 20 deg, structure-tensor coherence): the broad lean is the statistic that '
                 'moved the eye most. Traps: `patch` is a reserved word in WGSL; a 2D-isotropic fine field scribbles (the gif\'s lines '
                 'are long and smooth). By eye 64: the texture and motion are the reference\'s kind, its particular field (vertical '
                 'seams, a wavy band at the left, the eyes) is not copied.'),
        'verified': '2026-11-09',
        'eye': 64,
        'rounds': 8,
        'derivedFrom': 'half-ring-turns',
        'capture': {'frames': '0:14'},
        'metrics': {'overall': round(m['overall'], 3), **{k: round(m[k]['sim'], 3) for k in keys if k in m and isinstance(m[k], dict) and m[k].get('sim') is not None}},
    }
    rdir = os.path.join(ROOT, 'recipes', 'dither-1bit', 'grain-screen')
    os.makedirs(rdir, exist_ok=True)
    shutil.copyfile(os.path.join(HERE, '..', 'screen.wgsl'), os.path.join(rdir, 'screen.wgsl'))
    out = os.path.join(ROOT, 'recipes', 'dither-1bit', 'grain-screen.json')
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, indent=1)
    print('wrote', out)


if __name__ == '__main__':
    main()
