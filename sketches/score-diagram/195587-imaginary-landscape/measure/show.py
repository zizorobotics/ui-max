"""Print a summary of a document's systems (paper-ink-2). python show.py <piece.json> [system] [chars]"""
import json
import sys

d = json.load(open(sys.argv[1], encoding='utf-8'))
if len(sys.argv) > 2 and sys.argv[2] == '--items':
    s = d['systems'][sys.argv[3]]
    print({k: v for k, v in s.items() if k != 'generate'})
    for g in s.get('generate', []):
        print({k: (v if k not in ('angles', 'music', 'pick', 'bars') else f'<{len(v)}>') for k, v in g.items()})
elif len(sys.argv) > 2:
    s = json.dumps(d['systems'][sys.argv[2]], ensure_ascii=True)
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 2000
    print(s[:n])
    print('... length', len(s))
else:
    for k, s in d['systems'].items():
        print(k, s.get('type'), [g.get('shape') for g in s.get('generate', [])] if isinstance(s.get('generate'), list) else '')
