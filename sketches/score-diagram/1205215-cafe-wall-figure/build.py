"""Writes piece.json for arena-1205215 (a printed journal figure: a cafe-wall photograph, a photograph of a staggered
brick wall, the Mueller-Lyer pair, two stippled blocks on a baseline, italic panel letters), from the measures in
measure/cafe.py, boxes.py and the profiles noted below. Pixel (i, j) covers [i, i + 1] x [j, j + 1].

python sketches/score-diagram/1205215-cafe-wall-figure/build.py
"""
import json
import os
import random

HERE = os.path.dirname(os.path.abspath(__file__))

# the cafe wall: rows (y0, y1) and the grey tiles' measured left/right edges per row (measure/cafe.py)
ROWS = [(77.0, 101.6), (103.4, 126.3), (128.3, 151.6), (153.3, 176.6), (178.6, 202.2)]
EDGES = [
    [71.93, 95.35, 119.15, 143.01, 166.93, 190.58, 214.46, 238.1, 262.67, 270.3],
    [55.16, 59.77, 83.41, 107.45, 130.86, 154.95, 178.71, 202.69, 226.14, 250.14],
    [70.34, 94.2, 117.83, 141.76, 165.37, 189.35, 212.94, 236.88, 261.0, 270.35],
    [55.26, 60.2, 84.06, 107.89, 131.3, 155.47, 179.03, 203.05, 226.97, 250.63],
    [71.02, 94.92, 118.74, 142.58, 166.32, 190.05, 213.96, 237.83, 261.86, 270.8],
]
# grey tiles: (a, b) pairs from the edge lists (row 1 starts black, row 2 starts with a grey sliver at the frame)
GREY_PAIRS = [[(0, 1), (2, 3), (4, 5), (6, 7), (8, 9)], [(0, 1), (2, 3), (4, 5), (6, 7), (8, 9)], [(0, 1), (2, 3), (4, 5), (6, 7), (8, 9)],
              [(0, 1), (2, 3), (4, 5), (6, 7), (8, 9)], [(0, 1), (2, 3), (4, 5), (6, 7), (8, 9)]]
# row 2 and 4 list [sliver start, sliver end, black end = grey start, ...]: their grey tiles are (0,1) the sliver, then (2,3)...
TILE = '#777777'
MORTAR = '#2e2e2e'
DARK = '#010101'

# the brick wall: per column (left brick x0..x1, right brick x0..x1) and the brick rows (y0, y1) it carries
COLS = [((88.0, 104.5), (97.0, 113.5)), ((124.0, 141.5), (133.0, 150.5)), ((161.0, 177.8), (170.0, 187.5)),
        ((197.0, 213.8), (206.0, 222.5)), ((233.0, 249.6), (242.0, 255.8))]
LOW_ROWS = [(309.0, 317.0), (317.6, 325.6), (326.2, 334.6), (335.2, 343.6), (344.2, 352.4), (353.0, 361.6), (362.2, 371.2)]
COL1_UPPER = [(255.0, 263.4), (264.0, 272.8), (273.4, 281.8), (282.4, 290.6), (291.2, 299.6), (300.2, 308.6)]


def boxes_from_edges(row, pairs, y0, y1):
    e = EDGES[row]
    return [{"shape": "box", "rect": [round(e[a], 2), y0, round(e[b] - e[a], 2), round(y1 - y0, 2)], "fill": TILE} for a, b in pairs]


def stipple(rect, density, seed):
    """a scanned stipple: dots at random (seeded), sizes 0.8..1.4 px"""
    rng = random.Random(seed)
    x0, y0, w, h = rect
    n = int(w * h * density)
    return [{"at": [round(x0 + 0.7 + rng.random() * (w - 1.4), 2), round(y0 + 0.7 + rng.random() * (h - 1.4), 2)], "size": round(0.7 + 0.4 * rng.random(), 2)} for _ in range(n)]


def main():
    photo = [
        # the cafe-wall photograph: the dark frame and the black tiles are one ground; grey tiles, mortar, the skirting
        {"shape": "box", "rect": [50.5, 68.7, 225.7, 153.5], "fill": DARK},
    ]
    for r, (y0, y1) in enumerate(ROWS):
        photo += boxes_from_edges(r, GREY_PAIRS[r], y0, y1)
    for ym in (102.5, 127.3, 152.45, 177.6):
        photo.append({"shape": "box", "rect": [55.0, round(ym - 0.9, 2), 216.0, 1.8], "fill": MORTAR})
    photo += [
        {"shape": "box", "rect": [55.0, 75.6, 216.0, 1.6], "fill": "#3a3a3a"},
        {"shape": "box", "rect": [55.0, 202.6, 216.0, 6.2], "fill": "#262626"},
        {"shape": "box", "rect": [55.0, 208.8, 216.0, 9.2], "fill": {"linear": [0, 208.8, 0, 218.0], "stops": ["#5e5e5e", [0.55, "#b2b2b2"], "#9c9c9c"], "space": "srgb"}},
        # the brick-wall photograph: a dark room, a lighter corner top left, a shelf line, the bricks, the sign
        {"shape": "box", "rect": [50.5, 238.6, 225.7, 153.6], "fill": DARK},
        {"shape": "box", "rect": [52.0, 240.0, 22.0, 24.0], "fill": "#2a2a2a", "feather": 4},
        {"shape": "box", "rect": [75.0, 241.6, 57.0, 1.8], "fill": "#9a9a9a"},
        {"shape": "box", "rect": [158.0, 299.6, 104.0, 1.4], "fill": "#5a5a5a"},
    ]
    for k, (y0, y1) in enumerate(COL1_UPPER):
        L, R = COLS[0]
        x0, x1 = (R if k % 2 == 0 else L)
        photo.append({"shape": "box", "rect": [x0, y0, round(x1 - x0, 2), round(y1 - y0, 2)], "fill": "#d6d6d6"})
    for c, (L, R) in enumerate(COLS):
        for k, (y0, y1) in enumerate(LOW_ROWS):
            x0, x1 = (L if (k + c) % 2 == 0 else R)
            photo.append({"shape": "box", "rect": [x0, y0, round(x1 - x0, 2), round(y1 - y0, 2)], "fill": "#d6d6d6" if c == 0 else "#cdcdcd"})
    photo += [
        {"shape": "box", "rect": [124.0, 263.0, 5.0, 7.0], "fill": "#bdbdbd"},
        {"shape": "box", "rect": [124.0, 281.0, 5.0, 7.0], "fill": "#bdbdbd"},
        {"shape": "box", "rect": [156.6, 260.3, 59.9, 14.3], "fill": "#e6e6e6"},
    ]

    doc = {
        "name": "1205215-cafe-wall-figure",
        "ref": "arena-1205215",
        "label": "nothing new to the library: the cafe wall as measured tile rows, and a photo layer laid on the page with print grain that scales with tone (inline)",
        "width": 296, "height": 648, "fps": 1, "loop": 1, "seed": 5,
        "background": "#ffffff",
        "systems": {
            "photos": {"type": "shape", "gamma": "srgb", "shapes": photo, "into": "photo"},
            "print": {"type": "shader", "fs": "file:print.wgsl", "inputs": {"photo": "@photo"}, "params": {"soften": 0.16, "grain": 0.12}, "blend": "alpha"},
            "sign": {
                "type": "strokes", "width": 0.7, "color": "#2a2a2a", "gamma": "srgb", "opacity": 0.85,
                "generate": [
                    {"shape": "text", "text": "GOIN DOWN", "style": "hand", "box": [160.5, 261.6, 194.0, 266.8], "seed": 3},
                    {"shape": "text", "text": "THE DOWNSTAIRS", "style": "hand", "box": [159.0, 268.6, 213.5, 273.0], "seed": 4},
                ],
            },
            "lines": {
                "type": "strokes", "width": 1.6, "cap": "butt", "join": "miter", "color": "#000000", "gamma": "srgb",
                "paths": [
                    {"points": [[92.6, 441.2], [115.0, 427.1], [137.3, 441.2]]},
                    {"points": [[115.0, 427.1], [115.0, 509.2]]},
                    {"points": [[92.6, 494.6], [115.0, 509.2], [137.3, 494.6]]},
                    {"points": [[211.0, 413.1], [232.5, 426.7], [254.7, 413.1]]},
                    {"points": [[232.5, 426.7], [232.5, 508.7]]},
                    {"points": [[211.0, 522.5], [232.5, 508.7], [254.7, 522.5]]},
                ],
            },
            "blocks": {
                "type": "shape", "gamma": "srgb",
                "shapes": [
                    {"shape": "box", "rect": [105.0, 592.3, 25.8, 45.0], "stroke": "#111111", "strokeWidth": 1.25, "align": "center"},
                    {"shape": "box", "rect": [187.3, 592.3, 25.6, 45.0], "stroke": "#111111", "strokeWidth": 1.25, "align": "center"},
                    {"shape": "box", "rect": [187.3, 564.2, 25.6, 28.1], "stroke": "#111111", "strokeWidth": 1.3, "align": "center"},
                    {"shape": "box", "rect": [49.9, 636.47, 229.8, 3.13], "fill": "#000000"},
                ],
            },
            "stipple": {
                "type": "strokes", "color": "#3c3c3c", "gamma": "srgb", "opacity": 0.9,
                "dots": stipple([105.6, 592.9, 24.6, 43.6], 0.42, 11) + stipple([187.9, 592.9, 24.4, 43.6], 0.42, 12),
            },
            "la": {"type": "glyphs", "text": "(a)", "font": "italic 400 10px 'Times New Roman'", "box": [49.29, 56.5, 59.67, 62.39], "color": "#000000", "gamma": "srgb"},
            "lb": {"type": "glyphs", "text": "(b)", "font": "italic 400 10px 'Times New Roman'", "box": [50.98, 411.64, 61.82, 420.1], "color": "#000000", "gamma": "srgb"},
            "lc": {"type": "glyphs", "text": "(c)", "font": "italic 400 10px 'Times New Roman'", "box": [50.73, 563.86, 60.94, 571.49], "color": "#000000", "gamma": "srgb"},
        },
        "post": [],
        "display": {"flat": True},
        "source": ["reference: the tile edges of the cafe wall, the brick columns and rows, the sign's box and every line's end points, measured from the scan's pixels"],
        "note": "op & warp + paper & ink / process: a printed journal figure scanned small. Panel (a) is two photographs: the cafe wall as five rows of grey tiles on a black ground (every tile edge measured per row: alternate rows shifted half a 23.8 px tile), dark 1.8 px mortar lines, the skirting and a lit band below, all in a black frame; and a dark room with five columns of staggered white bricks and a hand-lettered sign (stand-in words: the sign's text is too small to read). Both get a seeded grain inside their frames. Panel (b) is the Mueller-Lyer pair as 1.6 px pen lines on measured end points; panel (c) two blocks with a scanned stipple (seeded dots) on a 3.1 px baseline, one capped by an empty box. Italic panel letters in Times on measured ink boxes. A 0.3 blur over everything for the scan. Refuses: the photographs' own content beyond their tile pattern (stand-ins), colour.",
    }
    with open(os.path.join(HERE, 'piece.json'), 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, indent=1)
    print('wrote piece.json', len(photo), 'photo shapes')


if __name__ == '__main__':
    main()
