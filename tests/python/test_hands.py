"""Plain-assert tests for tools/hand.py: thinning, the stroke graph, slant, finding lines and capturing a hand, on
synthetic handwriting drawn from a small alphabet with known proportions and slant.

  python tests/python/test_hands.py            exit 0 when every test passes (npm test runs it through
                                               tests/unit/hands.test.mjs)
  python tests/python/test_hands.py capture    only the tests whose name contains 'capture'
"""
import json, math, sys, tempfile, traceback
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import hand as H  # noqa: E402

TESTS = []


def test(fn):
    TESTS.append(fn)
    return fn


# ---------------------------------------------------------------- a small alphabet on the cap grid (cap line 0,
# baseline 10, x-height 5): centre lines a writer would draw
def ring(cx, cy, rx, ry, n=28):
    return [(cx + rx * math.cos(2 * math.pi * k / n), cy + ry * math.sin(2 * math.pi * k / n)) for k in range(n + 1)]


ALPHA = {
    'o': (4.0, [ring(2, 7.5, 2, 2.5)]),
    'n': (3.4, [[(0, 5), (0, 10)], [(0, 6.2), (0.6, 5.3), (1.7, 5), (2.8, 5.3), (3.4, 6.2), (3.4, 10)]]),
    'e': (3.8, [[(0.1, 7.6), (3.8, 7.6), (3.6, 6.4), (2.9, 5.4), (1.9, 5.0), (0.9, 5.4), (0.2, 6.5), (0.1, 7.8), (0.5, 9.1), (1.4, 9.9), (2.6, 10), (3.6, 9.4)]]),
    'l': (0.0, [[(0, 0), (0, 10)]]),
    't': (2.2, [[(1, 1.5), (1, 9.2), (1.4, 10), (2.2, 10)], [(0, 5), (2.2, 5)]]),
    'a': (3.4, [[(3.4, 5.8), (2.7, 5.1), (1.7, 5), (0.7, 5.5), (0.1, 6.7), (0.1, 8.4), (0.7, 9.6), (1.7, 10), (2.7, 9.6), (3.4, 8.6)], [(3.4, 5), (3.4, 10)]]),
}


def write_page(lines, cap=40.0, slant=8.0, pen=4.0, size=(900, 260), x0=30, base0=90, line_gap=1.9):
    """draw lines of words with the alphabet: → image, each line's ink box and the words' ink boxes"""
    k, t = cap / 10, math.tan(math.radians(slant))
    ss = 4
    im = Image.new('L', (size[0] * ss, size[1] * ss), 255)
    dr = ImageDraw.Draw(im)
    boxes, words_out = [], []
    for li, text in enumerate(lines):
        base = base0 + li * line_gap * cap
        x = x0
        lbox = [1e9, 1e9, -1e9, -1e9]
        wboxes = []
        for word in text.split():
            wb = [1e9, 1e9, -1e9, -1e9]
            for ch in word:
                w, strokes = ALPHA[ch]
                for st in strokes:
                    pts = [((x + (u + (10 - y) * t) * k) * ss, (base - (10 - y) * k) * ss) for u, y in st]
                    dr.line(pts, fill=0, width=int(pen * ss), joint='curve')
                    for px, py in (pts[0], pts[-1]):
                        r = pen * ss / 2
                        dr.ellipse((px - r, py - r, px + r, py + r), fill=0)
                    for px, py in pts:
                        wb = [min(wb[0], px / ss), min(wb[1], py / ss), max(wb[2], px / ss), max(wb[3], py / ss)]
                x += (w + 0.9) * k
            r = pen / 2
            wb = [wb[0] - r, wb[1] - r, wb[2] + r, wb[3] + r]
            wboxes.append(wb)
            lbox = [min(lbox[0], wb[0]), min(lbox[1], wb[1]), max(lbox[2], wb[2]), max(lbox[3], wb[3])]
            x += 3.0 * k
        boxes.append([lbox[0] - 3, lbox[1] - 3, lbox[2] + 3, lbox[3] + 3])
        words_out.append(wboxes)
    small = im.resize(size, Image.BOX)
    return small, boxes, words_out


# ---------------------------------------------------------------- tests
@test
def thinning_and_graph():
    m = np.zeros((40, 80), bool)
    m[17:24, 10:70] = True                       # a 7 px bar
    sk = H.zhang_suen(m)
    Bn, An = H.crossing_numbers(sk)
    assert sk.sum() > 50 and (Bn[sk] <= 2).all(), 'a bar thins to one line of pixels'
    nodes, edges = H.skeleton_graph(sk)
    assert len(edges) == 1 and len(edges[0]['px']) >= 50, f'one edge end to end ({len(edges)})'
    # a cross: four arms meeting; straight continuation pairs them into two strokes
    c = np.zeros((61, 61), bool)
    c[28:33, 5:56] = True
    c[5:56, 28:33] = True
    sk = H.zhang_suen(c)
    nodes, edges = H.skeleton_graph(sk)
    edges = H.prune(nodes, edges, 4)
    for e in edges:
        rc = np.asarray(e['px'], float)
        e['x'], e['y'] = rc[:, 1] + 0.5, rc[:, 0] + 0.5
        e['u'], e['w'] = e['x'], np.ones(len(rc))
    strokes = H.letter_strokes(edges, 5, nodes)
    assert len(strokes) == 2, f'a cross is two strokes ({len(strokes)})'
    for pts, closed in strokes:
        span = np.ptp(pts[:, 0]) + np.ptp(pts[:, 1])
        assert span > 40, f'each runs straight through ({span:.1f})'
    # a ring is one closed stroke
    yy, xx = np.mgrid[0:60, 0:60]
    rr = np.hypot(xx - 30, yy - 30)
    sk = H.zhang_suen((rr > 16) & (rr < 22))
    nodes, edges = H.skeleton_graph(sk)
    assert len(edges) == 1 and edges[0]['closed'], 'a ring closes'


@test
def slant_recovered():
    for slant in (12.0, -8.0, 0.0):
        im, boxes, _ = write_page(['lent tell'], slant=slant)
        g = np.asarray(im, np.float32) / 255
        x0, y0, x1, y1 = [int(v) for v in boxes[0]]
        got = H.slant_of(g[y0:y1, x0:x1] < 0.5)
        assert abs(got - slant) <= 1.0, f'slant {slant}: measured {got}'


@test
def find_lines():
    im, boxes, _ = write_page(['note tea lent', 'one late tone'])
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / 'page.png'
        im.save(p)
        found = H.find(str(p))
    assert len(found) >= 2, found
    for b in boxes:
        hit = [f for f in found if f['box'][0] <= b[0] + 6 and f['box'][2] >= b[2] - 6 and f['box'][1] <= b[1] + 8 and f['box'][3] >= b[3] - 8]
        assert hit, f'line {b} not found in {[f["box"] for f in found]}'


@test
def capture_round_trip():
    lines = ['note tea lent', 'one late tone']
    im, boxes, wboxes = write_page(lines, slant=8.0, cap=40, pen=4)
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / 'page.png'
        im.convert('RGB').save(p)
        hand, _ = H.capture(str(p), [(b, t) for b, t in zip(boxes, lines)], name='round trip')
    m = hand['metrics']
    assert abs(m['slant'] - 8.0) <= 1.5, f'slant {m["slant"]}'
    # x-height over the ascender (an l), ink to ink: (5 + pen) / (10 + pen)
    want = (5 + 1) / (10 + 1)
    assert abs(m['xHeight'] - want) <= 0.06, f'x-height {m["xHeight"]} ({want:.3f})'
    assert set(hand['letters']) == set('noteal'), f'letters {sorted(hand["letters"])}'
    assert abs(hand['pen']['px'] - 4) <= 0.8, f'pen {hand["pen"]["px"]} px'
    # the o comes back as the o drawn: upright, on the grid, its centre line within a few hundredths of the cap
    o = hand['letters']['o'][0]
    got = np.concatenate([np.array(s).reshape(-1, 3)[:, :2] for s in o['s']])
    true = np.array(ALPHA['o'][1][0])
    true[:, 0] -= true[:, 0].min()
    true[:, 1] = 10 - (10 - true[:, 1]) * (10 / (10 + 1)) * 1   # cap measured ink to ink: 10 units of centre line + a pen
    d = H.chamfer(H.resample_pts(got, 0.2), H.resample_pts(true, 0.2))
    assert d < 0.45, f'o shape off by {d:.3f} units on average'
    # every word's ink box where it was drawn
    for L, wb in zip(hand['from']['lines'], wboxes):
        assert len(L['words']) == len(wb)
        for w, b in zip(L['words'], wb):
            assert all(abs(p - q) <= 2.0 for p, q in zip(w['box'], b)), f'{w["text"]}: {w["box"]} vs {[round(v, 1) for v in b]}'
    assert hand['joins'] < 0.2, f'printed letters do not join ({hand["joins"]})'


# ---------------------------------------------------------------- the capture fixes (2026-11-07), one test each
def coverage_of(im):
    return 1 - np.asarray(im, np.float32) / 255


def grainy(cov, seed=3, drop=0.45, specks=300, clump=0.9):
    """pencil on paper: the stroke's darkness broken by clumps of grain where the paper shows through (a share `drop` of
    the stroke a quarter as dark) and specks on the paper"""
    rng = np.random.default_rng(seed)
    noise = ndi.gaussian_filter(rng.random(cov.shape), clump)
    clumps = noise < np.quantile(noise, drop)
    g = cov * np.where(clumps, 0.25, 1.0) * 0.8
    H, W = cov.shape
    for _ in range(specks):
        y, x = rng.integers(0, H - 2), rng.integers(0, W - 2)
        g[y:y + 2, x:x + 2] = np.maximum(g[y:y + 2, x:x + 2], 0.7)
    return np.clip(g, 0, 1)


def save_grey(cov, path):
    Image.fromarray((255 * (1 - cov)).astype(np.uint8)).convert('RGB').save(path)


def capture_cov(cov, boxes, lines, rgb=None, name='test'):
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / 'page.png'
        if rgb is None:
            save_grey(cov, p)
        else:
            Image.fromarray((255 * np.clip(rgb, 0, 1)).astype(np.uint8)).save(p)
        return H.capture(str(p), [(b, t) for b, t in zip(boxes, lines)], name=name)


def stroke_counts(hand, ch):
    return [len(i['s']) for i in hand['letters'][ch]]


@test
def capture_grainy_pencil_stays_whole():
    """fix 1: grain is smoothed over before the ink is decided, specks dropped: letters keep their strokes, no stray dots"""
    lines = ['note tea lent', 'one late tone']
    im, boxes, _ = write_page(lines, pen=4)
    clean, _ = capture_cov(coverage_of(im), boxes, lines)
    hand, lns = capture_cov(grainy(coverage_of(im), drop=0.2, clump=0.5), boxes, lines)
    assert set(hand['letters']) == set('noteal'), sorted(hand['letters'])
    assert hand['pen']['grain'] > H.GRAINY > clean['pen']['grain'], f'grain {hand["pen"]["grain"]} (clean {clean["pen"]["grain"]})'
    # 300 specks on the page and grain through every stroke: at most one piece of all the kept letters comes back as a dot
    dots = [(ch, s) for ch in 'noteal' for inst in hand['letters'][ch] for s in inst['s'] if len(s) == 3]
    assert len(dots) <= 1, f'specks kept as dots: {dots}'
    for ch in 'noteal':
        most = max(len(i['s']) for i in clean['letters'][ch])
        for inst in hand['letters'][ch]:
            assert len(inst['s']) <= most + 1, f'{ch}: {len(inst["s"])} strokes (clean ink: up to {most})'


@test
def capture_coloured_ink_on_grain():
    """fix 2: blue ballpoint, hardly darker than a grey photostat's grain, is found by its colour"""
    lines = ['note tea lent']
    im, boxes, wboxes = write_page(lines, pen=4, size=(900, 160))
    cov = coverage_of(im)
    rng = np.random.default_rng(5)
    ground = 0.5 + ndi.gaussian_filter(rng.normal(0, 0.12, cov.shape), 1.2)   # dark grey grain
    grey = np.stack([ground] * 3, -1)
    ink = np.array([0.28, 0.33, 0.62])                                      # a faded blue
    rgb = grey * (1 - cov[..., None]) + ink * cov[..., None]
    hand, lns = capture_cov(cov, boxes, lines, rgb=rgb)
    assert lns[0]['line'].coloured, 'the ink was not taken by its colour'
    assert set(hand['letters']) == set('noteal'), sorted(hand['letters'])
    r, g, b = (int(hand['pen']['ink'][k:k + 2], 16) for k in (1, 3, 5))
    assert b > r + 20, f'ink {hand["pen"]["ink"]} is not blue'
    for w, wb in zip(hand['from']['lines'][0]['words'], wboxes[0]):
        assert all(abs(p - q) <= 3 for p, q in zip(w['box'], wb)), f'{w["text"]}: {w["box"]} vs {[round(v, 1) for v in wb]}'


@test
def capture_keeps_every_part_of_a_letter():
    """fix 3: a mark bigger than a dot is part of a letter, never dropped (only dot-sized specks may belong to none)"""
    ln = type('L', (), {})()
    ln.sw = 4.0

    def edge(x0, x1, y0, y1, n, a, b):
        x, y = np.linspace(x0, x1, n), np.linspace(y0, y1, n)
        return {'x': x, 'y': y, 'u': x.copy(), 'px': [(int(v), int(q)) for q, v in zip(x, y)], 'w': np.ones(n), 'a': a, 'b': b}
    # two narrow letters with a loose piece between them, a fifth of an x-height long (half an S, a cross-bar come away):
    # taking it in makes a letter far too wide, which made skipping it cheaper before
    edges = [edge(0, 0, 20, 60, 41, 1, 2), edge(30, 38, 40, 40, 9, 4, 5), edge(60, 60, 20, 60, 41, 6, 7)]
    by, joined, cuts = H.segment_word(edges, ['I', 'I'], ln, 40.0, (20, 60))
    kept = sum(len(es) for es in by)
    assert kept == 3, f'{kept} of 3 edges kept: {[len(es) for es in by]}'
    # a speck the size of a dot may be nobody's
    edges[1] = edge(30, 31, 40, 40, 2, 4, 5)
    by, joined, cuts = H.segment_word(edges, ['I', 'I'], ln, 40.0, (20, 60))
    assert sum(len(es) for es in by) in (2, 3)


@test
def capture_cuts_rules_and_arrow_lines():
    """fix 4: a table's rule through a line's box and an arrow line running into it are not part of any letter"""
    lines = ['note tea lent']
    im, boxes, wboxes = write_page(lines, pen=4, size=(900, 200), x0=120)
    cov = coverage_of(im)
    x0, y0, x1, y1 = [int(v) for v in boxes[0]]
    gap = int((wboxes[0][0][2] + wboxes[0][1][0]) / 2)
    cov[:, gap - 1:gap + 2] = 1                      # a table's rule down the gap between two words, the page's full height
    first = int(wboxes[0][0][0])
    cov[y0 + 25:y0 + 28, :first - 1] = 1             # an arrow line from the page's edge up to the first letter
    hand, _ = capture_cov(cov, boxes, lines)
    assert [w['text'] for w in hand['from']['lines'][0]['words']] == lines[0].split()
    cap = hand['from']['lines'][0]['cap']
    for ch in 'noteal':
        for inst in hand['letters'][ch]:
            ys = np.concatenate([np.array(s).reshape(-1, 3)[:, 1] for s in inst['s']])
            assert ys.min() > -3 and ys.max() < 13, f'{ch}: reaches {ys.min():.1f}..{ys.max():.1f} (a rule taken in)'
            assert inst['w'] < 6.5, f'{ch}: {inst["w"]} wide'
    assert abs(cap - 44) < 0.15 * 44, f'cap {cap}'


@test
def capture_size_from_the_box_with_few_letters():
    """fix 5: a line with fewer than three letters to measure by takes its cap height from its ink box"""
    lines = ['ae']
    im, boxes, _ = write_page(lines, pen=4, size=(300, 160))
    hand, _ = capture_cov(coverage_of(im), boxes, lines)
    cap = hand['from']['lines'][0]['cap']
    assert abs(cap - 44) < 0.15 * 44, f'cap {cap} px (the drawn cap is 40 px of centre line plus the pen)'


@test
def capture_heavy_pen_and_grain():
    """fix 6: a heavy pen measures its real width; grain shows in the hand's pen (clean ink near 0)"""
    lines = ['note tea lent']
    im, boxes, _ = write_page(lines, pen=12, cap=80, size=(1800, 320), base0=180)
    hand, _ = capture_cov(coverage_of(im), boxes, lines)
    assert abs(hand['pen']['px'] - 12) <= 0.15 * 12, f'pen {hand["pen"]["px"]} px for 12'
    assert hand['pen']['grain'] < H.GRAINY, f'clean ink grain {hand["pen"]["grain"]}'
    # the grainy page's grain shows in the hand's pen too
    lines = ['note tea lent', 'one late tone']
    im, boxes, _ = write_page(lines, pen=3)
    hand, _ = capture_cov(grainy(coverage_of(im)), boxes, lines)
    assert hand['pen']['grain'] > H.GRAINY, f'grainy pen grain {hand["pen"]["grain"]}'


@test
def find_grainy_lines_set_close():
    """fix 7: the finder smooths pencil grain before it groups marks, and splits lines written close together"""
    lines = ['note tea lent', 'one late tone']
    im, boxes, _ = write_page(lines, pen=6)
    cov = grainy(coverage_of(im), drop=0.6, specks=0)
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / 'page.png'
        save_grey(cov, p)
        found = H.find(str(p))
    for b in boxes:
        hit = [f for f in found if abs((f['box'][1] + f['box'][3]) / 2 - (b[1] + b[3]) / 2) < 15]
        assert hit and max(f['box'][2] - f['box'][0] for f in hit) > 0.8 * (b[2] - b[0]), f'line {b}: {[f["box"] for f in hit]}'


@test
def check_tool_skips_what_the_base_style_cannot_write():
    """fix 7: hand.mjs check leaves out words the base style cannot write (a hand's own 少), instead of crashing"""
    lines = ['note 少']
    ALPHA['少'] = (4.0, [[(2, 0), (2, 10)], [(0.2, 4), (1, 7)], [(3.8, 4), (3, 7)], [(4, 9), (0.5, 11)]])
    try:
        im, boxes, _ = write_page(lines, pen=4, size=(500, 160))
    finally:
        del ALPHA['少']
    import subprocess
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / 'page.png'
        save_grey(coverage_of(im), p)
        hand, _ = H.capture(str(p), [(boxes[0], lines[0])], name='cjk')
        hp = Path(d) / 'hand.json'
        hp.write_text(json.dumps(hand, ensure_ascii=False), encoding='utf-8')
        r = subprocess.run(['node', str(ROOT / 'tools' / 'hand.mjs'), 'check', str(hp)], cwd=ROOT, capture_output=True, text=True, encoding='utf-8')
    assert r.returncode == 0, r.stderr[-600:]
    assert 'left out' in r.stdout, r.stdout


@test
def capture_writes_the_hand_on_a_console_that_cannot_show_it():
    """a console on a code page without 少 (Windows cp1252) gets '?' in the report, and the hand is written all the same"""
    import os
    import subprocess
    lines = ['note 少']
    ALPHA['少'] = (4.0, [[(2, 0), (2, 10)], [(0.2, 4), (1, 7)], [(3.8, 4), (3, 7)], [(4, 9), (0.5, 11)]])
    try:
        im, boxes, _ = write_page(lines, pen=4, size=(500, 160))
    finally:
        del ALPHA['少']
    with tempfile.TemporaryDirectory() as d:
        p, hp = Path(d) / 'page.png', Path(d) / 'hand.json'
        save_grey(coverage_of(im), p)
        box = ','.join(str(round(float(v), 2)) for v in boxes[0])
        r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'hand.py'), 'capture', str(p), '--line', f'{box}:{lines[0]}', '--out', str(hp)],
                           cwd=ROOT, capture_output=True, env={**os.environ, 'PYTHONIOENCODING': 'cp1252'})
        assert r.returncode == 0, r.stderr.decode('utf-8', 'replace')[-600:]
        hand = json.loads(hp.read_text(encoding='utf-8'))
    assert '少' in hand['letters'], sorted(hand['letters'])


def main(argv):
    only = argv[1] if len(argv) > 1 else ''
    failed = 0
    for fn in TESTS:
        if only and only not in fn.__name__:
            continue
        try:
            fn()
            print(f'ok   {fn.__name__}')
        except Exception:
            failed += 1
            print(f'FAIL {fn.__name__}')
            traceback.print_exc()
    print('all passed' if not failed else f'{failed} failed')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
