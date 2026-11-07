"""Combine the build bots' result files into one table: predicted vs reached per lane, what the library gained, the gaps.

  python research/build/aggregate.py          writes research/build/README.md and summary.json
  python research/build/aggregate.py --brief  prints the per-lane progress only
"""
import glob, json, os, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))


def load():
    lanes = {}
    for p in sorted(glob.glob(os.path.join(HERE, 'lanes', '*.json'))):
        L = json.load(open(p, encoding='utf-8'))
        lanes[L['slug']] = L
    results, bad = {}, []
    for p in sorted(glob.glob(os.path.join(HERE, 'results', 'arena-*.json'))):
        try:
            d = json.load(open(p, encoding='utf-8'))
            results[d.get('id') or os.path.basename(p)[:-5]] = d
        except Exception as ex:
            bad.append((os.path.basename(p), str(ex)[:80]))
    return lanes, results, bad


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def main():
    lanes, results, bad = load()
    by_lane = defaultdict(list)
    for slug, L in lanes.items():
        for it in L['items']:
            r = results.get(it['id'])
            if not r:
                continue
            reached = r.get('reached') or {}
            cmp = reached.get('compare') or {}
            by_lane[slug].append({
                'id': it['id'], 'bot': r.get('bot'), 'predicted': it['expected'], 'verdict': it['verdict'],
                'by_eye': num(reached.get('by_eye')), 'overall': num(cmp.get('overall')), 'region': num(cmp.get('region')),
                'rounds': r.get('rounds'), 'minutes': r.get('minutes'), 'searches': len(r.get('searches') or []),
                'reused': r.get('reused') or [], 'made': r.get('made') or {}, 'source': r.get('source') or [],
                'gaps': [g for g in (r.get('gaps') or []) if isinstance(g, dict)], 'piece': r.get('piece'),
                'misled': r.get('what_misled', ''), 'helped': r.get('what_helped', ''),
            })
    if '--brief' in sys.argv:
        for slug, L in lanes.items():
            print('%-16s %3d/%3d' % (slug, len(by_lane.get(slug, [])), L['count']))
        print('total', sum(len(v) for v in by_lane.values()), 'results' + ('; unreadable: %s' % bad if bad else ''))
        return

    rows = [r for v in by_lane.values() for r in v]
    out = ['# The build run so far\n']
    out.append('Result files in `results/` (one per reference, written by the bots), combined by `aggregate.py`. '
               '%d references built of %d.\n' % (len(rows), sum(L['count'] for L in lanes.values())))
    out.append('| lane | built | predicted (mean) | reached by eye (mean) | compare overall (mean) | 70+ | rounds (mean) | minutes (mean) | searches per ref |')
    out.append('|---|---|---|---|---|---|---|---|---|')
    for slug, L in lanes.items():
        rs = by_lane.get(slug, [])
        if not rs:
            out.append('| %s | 0 of %d | | | | | | | |' % (L['vibe'], L['count']))
            continue
        eye = [r['by_eye'] for r in rs if r['by_eye'] is not None]
        ov = [r['overall'] for r in rs if r['overall'] is not None]
        mean = lambda xs: (sum(xs) / len(xs)) if xs else None
        fmt = lambda x, d=0: ('%.*f' % (d, x)) if x is not None else '–'
        out.append('| %s | %d of %d | %s | %s | %s | %d | %s | %s | %s |' % (
            L['vibe'], len(rs), L['count'], fmt(mean([r['predicted'] for r in rs])), fmt(mean(eye)), fmt(mean(ov), 3),
            sum(1 for e in eye if e >= 70), fmt(mean([r['rounds'] for r in rs if num(r['rounds']) is not None]), 1),
            fmt(mean([r['minutes'] for r in rs if num(r['minutes']) is not None])), fmt(mean([r['searches'] for r in rs]), 1)))
    out.append('')
    out.append('## Per reference\n')
    out.append('| reference | lane | bot | verdict | predicted | by eye | compare | rounds | reused | made | took from the reference |')
    out.append('|---|---|---|---|---|---|---|---|---|---|---|')
    for slug, rs in by_lane.items():
        for r in rs:
            made = ', '.join((r['made'].get('templates') or []) + (r['made'].get('plugins') or []))
            out.append('| `%s` | %s | %s | %s | %s | %s | %s | %s | %s | %s | %s |' % (
                r['id'], slug, r['bot'] or '', r['verdict'], r['predicted'], r['by_eye'] if r['by_eye'] is not None else '–',
                ('%.3f' % r['overall']) if r['overall'] is not None else '–', r['rounds'] or '', len(r['reused']), made or '–',
                'yes' if r['source'] else ''))
    out.append('')
    gained = Counter()
    for r in rows:
        for k, v in r['made'].items():
            gained[k] += len(v or [])
    out.append('## What the library gained\n')
    out.append(', '.join('%s %d' % kv for kv in gained.items()) or 'nothing yet')
    out.append('')
    gaps = defaultdict(lambda: {'n': 0, 'points': 0.0, 'needs': Counter()})
    for r in rows:
        for g in r['gaps']:
            t = (g.get('tag') or g.get('need') or '?').strip().lower()
            gaps[t]['n'] += 1
            gaps[t]['points'] += num(g.get('points')) or 0
            if g.get('need'):
                gaps[t]['needs'][g['need'].strip()] += 1
    out.append('## Gaps the bots hit\n')
    out.append('| gap | references | points | the need most named |')
    out.append('|---|---|---|---|')
    for t, g in sorted(gaps.items(), key=lambda kv: -kv[1]['points']):
        out.append('| `%s` | %d | %.0f | %s |' % (t, g['n'], g['points'], (g['needs'].most_common(1)[0][0] if g['needs'] else '').replace('|', '/')[:120]))
    out.append('')
    out.append('## What misled the bots\n')
    for r in rows:
        if r['misled']:
            out.append('- `%s`: %s' % (r['id'], str(r['misled']).replace('\n', ' ')[:300]))
    if bad:
        out.append('\nUnreadable result files: %s' % bad)
    open(os.path.join(HERE, 'README.md'), 'w', encoding='utf-8').write('\n'.join(out) + '\n')
    json.dump({'built': len(rows), 'lanes': {s: len(v) for s, v in by_lane.items()}, 'gained': dict(gained),
               'gaps': {t: {'n': g['n'], 'points': g['points']} for t, g in gaps.items()}},
              open(os.path.join(HERE, 'summary.json'), 'w', encoding='utf-8'), indent=1)
    print('built %d; README.md and summary.json written' % len(rows))


if __name__ == '__main__':
    main()
