"""Parse this shift's JSON files (result files, pieces, templates) and report each one's bot / label / byte-order mark."""
import json
from pathlib import Path

ROOT = Path('C:/Users/ASUS/Documents/Claude/UI-Design')
files = ['research/build/results/arena-2122734.json', 'research/build/results/arena-47743789.json',
         'research/build/results/arena-47743793.json', 'sketches/chroma-field/2122734-orb-run/piece.json',
         'sketches/chroma-field/47743789-stick-heap/piece.json', 'sketches/chroma-field/47743793-stick-spill/piece.json',
         'recipes/chroma-field/orb-run.json', 'recipes/chroma-field/stick-heap.json']
for f in files:
    raw = (ROOT / f).read_bytes()
    doc = json.loads(raw.decode('utf-8'))
    print('%-60s ok  bom=%s  bot=%s  by_eye=%s  label=%s' % (
        f, raw[:3] == b'\xef\xbb\xbf', doc.get('bot', doc.get('recipe', {}).get('by')),
        doc.get('reached', {}).get('by_eye'), bool(doc.get('label'))))
