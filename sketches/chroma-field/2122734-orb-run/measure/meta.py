"""Put the label, source and reference into piece.json (a JSON edit without a byte-order mark)."""
import json

P = 'C:/Users/ASUS/Documents/Claude/UI-Design/sketches/chroma-field/2122734-orb-run/piece.json'
doc = json.load(open(P, encoding='utf-8'))
doc['ref'] = 'arena-2122734'
doc['label'] = ('a chemigram\'s dye run fitted to the print through a numpy twin of its own shader (the core narrows in a V, '
                'a fast cyan front), the emulsion brushed on in measured vertical strokes whose ends cut the pink')
doc['source'] = [
    'measured: every number of the shader fitted to the reference in OKLab by measure/twin.py (no pixels drawn)',
    'measured: the emulsion edge per column (measure/edge.py) and where the pink stops in each stroke (measure/brush.py)',
]
json.dump(doc, open(P, 'w', encoding='utf-8', newline='\n'), indent=1, ensure_ascii=False)
print('ok')
