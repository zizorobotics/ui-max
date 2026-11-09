"""arena-195587 (paper-ink-2): fan-written re-run, its fan re-fitted to the photograph. Run from the project root:
python sketches/score-diagram/195587-imaginary-landscape/measure/refit.py collection/arena/graphic-notation/195587-url-3-jpeg/original.jpg recipes/score-diagram/fan-written.json sketches/score-diagram/195587-imaginary-landscape/measure/refit.json
python sketches/score-diagram/195587-imaginary-landscape/build.py
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TEMPLATE = os.path.join(ROOT, 'recipes', 'score-diagram', 'fan-written.json')
REFIT = os.path.join(HERE, 'measure', 'refit.json')

UPPER = 1.4     # the upper set's item opacity (template 1.4; 1.65 with 1.3 below: 0.921 but 1.2x the print's ink)
LOWER = 1.0     # the lower set's (template 1; 1.6 / 1.8: 0.891, the core too dark)
TONE = '#f2f2f2'  # the template's #efefef printed 2-6 levels under the photograph's sheet
SCORE = 0.6     # the engraved score's opacity (template 0.6)
USE_REFIT = True  # ray angles and ends re-fitted to the photograph (measure/refit.py --unique)
REFIT_SETS = (1,)  # the lower fan only: in the dense upper bundle (set 0) the re-fit collapses rays onto the strongest
                   # lines and the bundle reads coarse (all sets: 0.883 without --unique, 0.909 with)

t = json.load(open(TEMPLATE, encoding='utf-8'))
fan = t['systems']['fan']
fan['generate'][0]['opacity'] = UPPER
fan['generate'][1]['opacity'] = LOWER
t['systems']['score']['opacity'] = SCORE
for p in t['post']:
    if p[0] == 'paper':
        p[1]['tone'] = TONE

edits = [f'paper tone #efefef -> {TONE}']
if USE_REFIT:
    fits = json.load(open(REFIT, encoding='utf-8'))
    ends = []
    for k, it in enumerate(fan['generate']):
        mine = [f for f in fits if f['set'] == k]
        assert len(mine) == len(it['angles'])
        new = []
        for (a, length), f in zip(it['angles'], mine):
            if f['end'] is None or k not in REFIT_SETS:
                new.append([a, length])
                end_a, end_r = a, length
            else:
                new.append([f['fit'], round(f['end'], 1)])
                end_a, end_r = f['fit'], f['end']
            ox, oy = it['origin']
            ends.append([round(ox + end_r * math.cos(math.radians(end_a)), 2),
                         round(oy + end_r * math.sin(math.radians(end_a)), 2)])
        it['angles'] = new
    fan['dots'][0]['points'] = ends
    edits.append('fan: the lower set\'s ray angles and ends re-fitted to the photograph (measure/refit.py --unique), the '
                 'note-head dots moved to the new ends')

piece = {k: v for k, v in t.items() if k not in ('recipe', 'derivedFrom', 'name')}
piece = {'name': '195587-imaginary-landscape',
         'label': 'the fan re-fitted to the photograph: each ray\'s angle searched for the line of most excess ink, its '
                  'end where that ink stops',
         **piece,
         'derivedFrom': {'name': 'fan-written', 'edits': edits},
         'source': ['reference: the fan\'s origin, the staves\' rects and bar lines and the lettering boxes measured off the '
                    'photograph by the calibration build (fan-notes, fan-written); every ray\'s angle and end re-fitted to '
                    'the photograph here (measure/refit.py); the title and headings transcribed'],
         'ref': 'arena-195587'}
json.dump(piece, open(os.path.join(HERE, 'piece.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
print('wrote piece.json:', len(piece['systems']), 'systems;', 'refit' if USE_REFIT else 'template rays')
