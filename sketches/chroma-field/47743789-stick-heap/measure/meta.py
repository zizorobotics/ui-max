"""Label, source and reference into piece.json (no byte-order mark)."""
import json

P = 'C:/Users/ASUS/Documents/Claude/UI-Design/sketches/chroma-field/47743789-stick-heap/piece.json'
doc = json.load(open(P, encoding='utf-8'))
doc['ref'] = 'arena-47743789'
doc['label'] = ('segment-detect: the tapered two-colour sticks fitted to the thumbnail by a capsule twin (greedy analysis by '
                'synthesis, end colours in closed form, the order read off the overlaps), written as shape capsules with '
                'sRGB gradients')
doc['source'] = [
    'measured: every stick (ends, radii, end colours, order) fitted to the thumbnail by measure/capsules.py; no pixels drawn',
    'measured: the title\'s box (measure/title.py and a zoom); its face a stand-in (Century Gothic)',
]
json.dump(doc, open(P, 'w', encoding='utf-8', newline='\n'), indent=1, ensure_ascii=False)
print('ok')
