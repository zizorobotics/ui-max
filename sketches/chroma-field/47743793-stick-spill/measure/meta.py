"""Label, source and reference into piece.json (no byte-order mark)."""
import json

P = 'C:/Users/ASUS/Documents/Claude/UI-Design/sketches/chroma-field/47743793-stick-spill/piece.json'
doc = json.load(open(P, encoding='utf-8'))
doc['ref'] = 'arena-47743793'
doc['label'] = ('stick-heap\'s fitter on the Day3 thumbnail; new: the white title\'s soft shadow, a blurred grey copy '
                'multiplied under it (a finish system), measured as a ring 2-3 px out and masked out of the fit so no pale '
                'stick explains it')
doc['source'] = [
    'measured: every stick (ends, radii, end colours, order) fitted to the thumbnail by stick-heap/capsules.py; no pixels drawn',
    'measured: the title\'s box, the same as Day2\'s; its face a stand-in (Century Gothic)',
]
json.dump(doc, open(P, 'w', encoding='utf-8', newline='\n'), indent=1, ensure_ascii=False)
print('ok')
