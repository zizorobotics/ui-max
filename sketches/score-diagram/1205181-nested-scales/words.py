"""paper-ink-1: word ink boxes per caption line, from tools/boxes.py's marks.

python words.py <ref> <lines.json>
lines.json: [{"band": [x0, y0, x1, y1], "text": "the words of the line"}]
prints one glyphs item per word: text and box (the union of its marks, specks included), and the gap list.
"""
import json
import sys
from pathlib import Path

ROOT = Path.cwd()
sys.path.insert(0, str(ROOT / 'tools'))
import boxes as B  # noqa: E402


def main():
    ref, spec = sys.argv[1], json.loads(Path(sys.argv[2]).read_text(encoding='utf-8'))
    gap = float(sys.argv[3]) if len(sys.argv) > 3 else 2.6
    rgb, g = B.load(ref)
    out = []
    for line in spec:
        x0, y0, x1, y1 = line['band']
        marks = B.boxes(g, (x0, y0, x1, y1), dark=True, min_px=1)
        marks.sort(key=lambda m: m['box'][0])
        words, cur = [], None
        for m in marks:
            b = m['box']
            if cur and b[0] - cur[2] <= gap:
                cur = [min(cur[0], b[0]), min(cur[1], b[1]), max(cur[2], b[2]), max(cur[3], b[3])]
            else:
                if cur:
                    words.append(cur)
                cur = list(b)
        if cur:
            words.append(cur)
        texts = line['text'].split()
        ok = len(texts) == len(words)
        print(f"line {line['text'][:40]!r}: {len(words)} ink words, {len(texts)} text words {'OK' if ok else 'MISMATCH'}")
        gaps = [round(words[k + 1][0] - words[k][2], 2) for k in range(len(words) - 1)]
        print('  gaps', gaps)
        for k, w in enumerate(words):
            t = texts[k] if k < len(texts) else '?'
            print(f'  {t!r:16} {[round(v, 2) for v in w]}')
            out.append({'text': t, 'box': [round(v, 2) for v in w]})
    Path(sys.argv[2]).with_suffix('.out.json').write_text(json.dumps(out, indent=1), encoding='utf-8')


main()
