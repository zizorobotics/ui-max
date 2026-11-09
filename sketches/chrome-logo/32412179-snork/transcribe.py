"""SNORK (arena-32412179): the logo's art pixels as a pixels sprite, said as the artist made it.

The pixel artist drew melting letters as solid masses in one grey, then carved every fold and drip back out as a
one-pixel slit of the black screen. This script reads pixelgrid.py's grid (2 px art pixels, phase 0,0 -> 320 x 256)
and writes the sprite as two elements, in that order:
  1. the silhouette: the ink closed by one art pixel (3 x 3), as runs in ink;
  2. the carve: silhouette minus ink, as runs in paper (the slits and pin holes cut back through the letters).
Painted in order the two give the reference's ink exactly (the carve is by construction the difference), so the
document stays pixel-identical while saying the structure: a remix can recolour, thicken or drop the carve alone.

  python sketches/chrome-logo/32412179-snork/transcribe.py      (rewrites piece.json's "systems" only)
  ... --template                                                 (also writes recipes/chrome-logo/snork-carve.json)
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
grid = json.loads((HERE / "pixelgrid.json").read_text(encoding="utf-8"))
rows = grid["grid"]
H, W = len(rows), len(rows[0])
ink = [[c == "#" for c in r] for r in rows]


def dilate(m):
    return [[any(m[yy][xx] for yy in range(max(0, y - 1), min(H, y + 2)) for xx in range(max(0, x - 1), min(W, x + 2)))
             for x in range(W)] for y in range(H)]


def erode(m):
    # outside the frame counts as set, so closing never eats the letters at the border
    return [[all((m[yy][xx] if 0 <= yy < H and 0 <= xx < W else True)
                 for yy in range(y - 1, y + 2) for xx in range(x - 1, x + 2)) for x in range(W)] for y in range(H)]


def fill_holes(m):
    seen = [[False] * W for _ in range(H)]
    stack = [(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(H) for x in (0, W - 1)]
    while stack:
        x, y = stack.pop()
        if not (0 <= x < W and 0 <= y < H) or seen[y][x] or m[y][x]:
            continue
        seen[y][x] = True
        stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    return [[m[y][x] or not seen[y][x] for x in range(W)] for y in range(H)]


# closing by one art pixel = the black screen opened by one: black thinner than 3 art px (the slits) joins the masses,
# while counters and the wide folds stay screen. Hole filling (fill_holes) was tried and dropped: it takes the O's and
# R's counters as carve (8239 px, 42 % of the ink), which is not how the letters were made.
closed = erode(dilate(ink))
sil = [[closed[y][x] or ink[y][x] for x in range(W)] for y in range(H)]
carve = [[sil[y][x] and not ink[y][x] for x in range(W)] for y in range(H)]


def runs_of(m):
    """{ "y" | "y0-y1": [[x0, x1], ...] } with identical consecutive rows merged; single pixels as bare x."""
    per = []
    for y in range(H):
        r, x = [], 0
        while x < W:
            if m[y][x]:
                a = x
                while x < W and m[y][x]:
                    x += 1
                r.append(a if x - 1 == a else [a, x - 1])
            else:
                x += 1
        per.append(r)
    out, y = {}, 0
    while y < H:
        if not per[y]:
            y += 1
            continue
        y1 = y
        while y1 + 1 < H and per[y1 + 1] == per[y]:
            y1 += 1
        out[str(y) if y1 == y else f"{y}-{y1}"] = per[y]
        y = y1 + 1
    return out


count = lambda m: sum(sum(r) for r in m)
check = [[sil[y][x] and not carve[y][x] for x in range(W)] for y in range(H)]
assert check == ink, "silhouette minus carve must be the ink exactly"

piece_path = HERE / "piece.json"
doc = json.loads(piece_path.read_text(encoding="utf-8"))
doc["systems"] = {
    "logo": {
        "type": "pixels",
        "ink": "#eeeeee",
        "paper": "#000000",
        "sprites": [{
            "id": "snork",
            "scale": grid["k"],
            "origin": [grid["phase"][0], grid["phase"][1]],
            "note": f"{W} x {H} art pixels on a {grid['k']} px grid at phase (0, 0); ink {count(ink)} art px = "
                    f"silhouette {count(sil)} minus carve {count(carve)}",
            "draw": [
                {"id": "silhouette", "note": "the letters as solid masses: the ink closed by one art pixel (black under 3 px wide joins them)",
                 "runs": runs_of(sil)},
                {"id": "carve", "color": "paper",
                 "note": "every fold, drip and pin hole cut back through the masses as slits of the black screen",
                 "runs": runs_of(carve)},
            ],
        }],
    }
}
def compact(text):
    """One art row per line: numeric arrays and lists of runs collapsed onto their key's line."""
    num = r"-?\d+(?:\.\d+)?"
    text = re.sub(r"\[\s*(" + num + r"(?:,\s*" + num + r")*)\s*\]", lambda m: "[" + re.sub(r"\s+", " ", m.group(1)) + "]", text)
    item = r"(?:\[[^\[\]]*\]|" + num + ")"
    return re.sub(r"\[\s*(" + item + r"(?:,\s*" + item + r")*)\s*\]", lambda m: "[" + re.sub(r",\s+", ", ", m.group(1)) + "]", text)


piece_path.write_text(compact(json.dumps(doc, indent=1)), encoding="utf-8")

# --template: the proven piece as a template (recipes/chrome-logo/snork-carve.json), metrics from the last compare
if "--template" in sys.argv:
    m = json.loads((HERE / "renders" / "metrics.json").read_text(encoding="utf-8"))
    tpl = {k: v for k, v in doc.items() if k not in ("derivedFrom", "ref", "recipe")}
    tpl["name"] = "snork-carve"
    tpl["recipe"] = {
        "family": "chrome-logo", "vibe": ["1-bit & stipple", "type as matter"], "origin": "bot-made", "by": "1-bit-stipple-1",
        "reference": "arena-32412179",
        "note": "A one-colour demoscene pixel logo (SNORK, a 640 x 512 Amiga screen on 2 px art pixels, #eeeeee on black) said "
                "as it was made: the melting letters drawn as solid masses, then every fold and drip carved back through them "
                "as one-pixel slits of the black screen. One pixels sprite, two elements in order: the silhouette (the ink "
                "closed by one art pixel, as runs in ink) and the carve (silhouette minus ink, 890 art px, as runs in paper). "
                "Pixel-identical (compare.py 1.000, 0 px differ). To reuse on another 1-bit logo: pixelgrid.py <ref> --json "
                "pixelgrid.json into the piece, then the piece's transcribe.py (sketches/chrome-logo/32412179-snork/) writes "
                "both run lists; recolour ink/paper, give the carve its own colour (a chrome groove), thicken or drop it, or "
                "animate the masses with frames and copies. Refuses anti-aliasing, blur, grain and grey: onebit with the ink "
                "at linear 0.855 (sRGB 238), tonemap none, dither 0.",
        "verified": "2026-11-08",
        "metrics": {k: v for k, v in m.items() if isinstance(v, (int, float))},
        "rounds": 2, "eye": 100, "derivedFrom": "house-props-doc", "capture": {"frames": "0"},
    }
    out = HERE.parents[2] / "recipes" / "chrome-logo" / "snork-carve.json"
    out.write_text(compact(json.dumps(tpl, indent=1)), encoding="utf-8")
    print(f"template -> {out}")
print(f"art {W} x {H}, ink {count(ink)}, silhouette {count(sil)}, carve {count(carve)}; "
      f"runs keys: silhouette {len(doc['systems']['logo']['sprites'][0]['draw'][0]['runs'])}, "
      f"carve {len(doc['systems']['logo']['sprites'][0]['draw'][1]['runs'])}")
