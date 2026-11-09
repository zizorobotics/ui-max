"""arena-670775 (paper-ink-2): four-elements-written's figure and measured label boxes, the labels set in a bold
old-style face (Bookman Old Style Bold, the descendant of the Victorian Old Style Antique such book blocks used) instead of
written. Run from the project root:  python sketches/score-diagram/670775-four-elements/build.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TEMPLATE = os.path.join(ROOT, 'recipes', 'score-diagram', 'four-elements-written.json')

FONT = '400 64px "Bookman Old Style"'
GROW = 0.1          # px on screen: weights the face to the print's stems (0.25 too heavy: region 0.856)
ANGLE = 45
WEIGHT = 1.85       # the pen; paper's bleed and level add ~1 px, so the rules print at ~2.8 px like the scan's

BLUR = 0            # 0.25 made the edges too soft (0.57 vs the scan's 0.74 hardness): 0.889
SQUASH = 0.35       # the press squashing ink unevenly along each rule (the scan's rules run 2.2-3.5 px)

t = json.load(open(TEMPLATE, encoding='utf-8'))
t['params']['weight']['value'] = WEIGHT
t['params']['squash']['value'] = SQUASH
if BLUR:
    t['post'] = t['post'] + [['blur', {'radius': BLUR}]]
labels = t['systems']['labels']['generate']
keys = ['AIR', 'hot', 'FIRE', 'fluid', 'moist', 'dry', 'WATER', 'cold', 'EARTH']

systems = {'figure': t['systems']['figure']}
for key, it in zip(keys, labels):
    g = {
        'type': 'glyphs',
        'text': it['text'],
        'font': FONT,
        'box': it['box'],
        'rotate': ANGLE,
        'color': '#ffffff',
    }
    if GROW:
        g['grow'] = GROW
    systems[key] = g

piece = {
    'name': '670775-four-elements',
    'label': 'the labels set in Bookman Old Style, the print\'s own old-style face, on the measured turned boxes; '
             'the pen thinned for paper\'s spread',
    'width': t['width'], 'height': t['height'], 'fps': t['fps'], 'loop': t['loop'], 'seed': t['seed'],
    'params': t['params'],
    'background': t['background'],
    'systems': systems,
    'post': t['post'],
    'display': t['display'],
    'derivedFrom': {'name': 'four-elements-written', 'edits': [
        'the written labels -> glyphs in Bookman Old Style Bold on the same measured, unturned boxes, rotate 45']},
    'note': 'paper & ink / process: a letterpress line block scanned. The ruled square and diamond are white coverage '
            '(max blend, mitred), the nine labels are set type: Bookman Old Style Bold (the Victorian Old Style Antique '
            'family such book blocks used) fitted to each label\'s ink box measured with the scan turned back 45 degrees, '
            'turned 45 degrees; then paper lays the coverage on the sheet. Refuses: written letters, blur, colour.',
    'source': ['reference: the rule positions and the nine label boxes measured off the scan (four-elements, '
               'four-elements-written); the label words transcribed'],
    'ref': 'arena-670775',
}
json.dump(piece, open(os.path.join(HERE, 'piece.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
print('wrote piece.json:', len(systems), 'systems')
