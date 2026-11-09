"""Write piece.json for arena-9600294 (THIS & THEN: text as a brush, ribbons dragged along a path).

    python sketches/type-ascii/9600294-ribbon-text/build.py

Each ribbon is a mouse path (points traced by eye on the gif's frames 18, 90 and 114) drawn by plugins/system/ribbon: a
band coloured by arc length, a text strip (THIS & THEN, or Basho's samidare haiku) that keeps its side of the band and
turns over where the path comes back, racetrack stripes, or a cyan-white-navy-red tape. The gif is two recorded
sessions spliced: session A (gif frames 111-148, then 0-62, then the page clears) and session B (frames 66-110). Each
ribbon's `draw` is a keyed driver over the frame: the share of its path the mouse has reached, 0 while its session is
off screen. The ribbons drawn in frames 18-60 are not traced.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
LOOP = 149
STRIP_T = [10, 10, 330, 48]       # "THIS & THEN" set into the strips layer: its ink box (period 350)
STRIP_H = [10, 70, 690, 108]      # the haiku (period 720)
TEXT_T = {"strip": STRIP_T, "period": 350, "ink": "#0a0a0a", "paper": "#ffffff"}
TEXT_H = {"strip": STRIP_H, "period": 720, "ink": "#ffffff", "paper": "#0a0a0a"}
STRIPES = {"stripes": [12, 0.45], "ink": "#0a0a0a", "paper": "#ffffff"}
TAPE = {"ramp": ["#46f0ff", [0.22, "#ffffff"], [0.47, "#14207e"], [0.74, "#ff3a14"], "#46f0ff"], "period": 600}

def keys(k):
    return {"driver": "keys", "over": "frame", "interp": "linear", "keys": k}

A_STILL = keys([[0, 1], [62, 1], [62.01, 0], [110.99, 0], [111, 1], [149, 1]])      # session A, already drawn
RIBBONS = [
    ("outer-A", 55, TEXT_T, 0, A_STILL,
     [(32, 712), (34, 600), (36, 450), (37, 300), (40, 175), (55, 95), (100, 48), (180, 32), (300, 30), (450, 30),
      (600, 34), (660, 60), (684, 120), (685, 250), (684, 400), (683, 520), (670, 585), (620, 612), (500, 614), (380, 613)]),
    ("haiku-A", 54, TEXT_H, 0, A_STILL,
     [(110, 700), (170, 628), (232, 576), (302, 528), (372, 472), (440, 400), (500, 330), (545, 262), (566, 210),
      (525, 172), (455, 150), (380, 128), (300, 113), (220, 105), (135, 100)]),
    ("tape-A1", 58, TAPE, 0, A_STILL,
     [(440, 88), (520, 108), (588, 158), (614, 240), (615, 330), (590, 410), (530, 455), (450, 492), (372, 540),
      (322, 600), (322, 660), (380, 690), (480, 692), (580, 692), (655, 692)]),
    # drawn from frame 114 round the loop to frame 18 (session A's t 3 -> 56)
    ("racetrack-A", 72, STRIPES, 0, keys([[0, 0.660], [18, 1], [62, 1], [62.01, 0], [114, 0], [148, 0.6415], [149, 0.660]]),
     [(78, 700), (72, 600), (76, 480), (86, 380), (102, 282), (132, 182), (200, 124), (300, 104), (420, 110),
      (482, 152), (492, 232), (470, 330), (430, 410), (330, 432), (222, 420), (150, 380), (128, 300), (168, 232),
      (258, 202), (352, 212)]),
    ("tape-A2", 56, TAPE, 260, keys([[0, 1], [62, 1], [62.01, 0], [144, 0], [148, 0.8], [149, 1]]),
     [(72, 452), (76, 520), (90, 580), (132, 628), (210, 650), (295, 628), (352, 594)]),
    ("inner-A", 48, TEXT_T, 90, keys([[0, 0], [3, 0], [18, 1], [62, 1], [62.01, 0], [149, 0]]),
     [(135, 366), (250, 372), (380, 366), (430, 320), (422, 250), (372, 206), (282, 186), (170, 182), (60, 186)]),
    ("outer-B", 55, TEXT_T, 0, keys([[0, 0], [66, 0], [90, 1], [110, 1], [110.01, 0], [149, 0]]),
     [(28, 712), (32, 560), (35, 400), (37, 250), (45, 150), (70, 80), (120, 40), (200, 26), (300, 30), (360, 56),
      (420, 40), (520, 26), (620, 42), (670, 92), (683, 160), (683, 262), (668, 332), (620, 402), (568, 462),
      (500, 530), (420, 574), (330, 600), (250, 616)]),
    ("tape-B", 56, TAPE, 0, keys([[0, 0], [90, 0], [108, 1], [110, 1], [110.01, 0], [149, 0]]),
     [(165, 545), (232, 480), (300, 420), (330, 362), (302, 300), (258, 290)]),
]

swatches = [{"shape": "box", "rect": [10, 14 + 17 * i, 24, 10], "fill": c, "stroke": "#7a7a7a", "strokeWidth": 1}
            for i, c in enumerate(["#46f0ff", "#ffffff", "#14207e", "#ff3a14", "#ff8a78"])]
doc = {
    "name": "9600294-ribbon-text",
    "ref": "arena-9600294",
    "label": "type as a brush: plugins/system/ribbon reads a text strip at (arc length, signed distance across) a drawn path, so the words keep their side and turn over on the way back",
    "source": ["reference: the eight ribbons' centre lines traced by eye on the gif's frames 18, 90 and 114, their widths, fills, draw-on timing and the two sessions' splice points; the words THIS & THEN and Basho's haiku"],
    "width": 720, "height": 720, "fps": 33.333, "loop": LOOP, "seed": 9600294,
    "background": "#b8b8b8",
    "plugins": ["system/ribbon"],
    "systems": {
        "stripT": {"type": "glyphs", "text": "THIS & THEN", "font": '900 80px "Arial Black"', "box": STRIP_T, "color": "#ffffff", "into": "strips"},
        "stripH": {"type": "glyphs", "text": "五月雨を　あつめてはやし　最上川", "font": '700 80px "Yu Gothic"', "box": STRIP_H, "color": "#ffffff", "into": "strips"},
        "ribbons": {"type": "ribbon", "strips": "@strips",
                    "ribbons": [{"id": n, "path": {"points": [list(p) for p in pts], "smooth": "smooth", "tolerance": 0.5}, "width": w,
                                 "fill": fill, "phase": ph, "draw": draw} for n, w, fill, ph, draw, pts in RIBBONS]},
        "swatches": {"type": "shape", "shapes": swatches, "gamma": "srgb"},
    },
    "display": {"flat": True},
}
(HERE / "piece.json").write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"piece.json: {len(RIBBONS)} ribbons")
