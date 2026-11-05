"""Plain-assert tests for tools/hand.py: thinning, the stroke graph, slant, finding lines and capturing a hand, on
synthetic handwriting drawn from a small alphabet with known proportions and slant.

  python tests/python/test_hands.py            exit 0 when every test passes (npm test runs it through
                                               tests/unit/hands.test.mjs)
  python tests/python/test_hands.py capture    only the tests whose name contains 'capture'
"""
import math, sys, tempfile, traceback
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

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
