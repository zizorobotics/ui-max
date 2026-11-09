"""A plate's caption as glyph boxes (noir-line-2, 2026-11-09): the ink marks tools/boxes.py finds, grouped into lines,
words and fragments, ready for one glyphs system per fragment (caption.mjs). No GPU.

  python recipes/score-diagram/bell-plate/caption.py arena-<id> x0 y0 x1 y1 <out.json> [--gap 6] [--dark]

lines      marks whose vertical centres lie within 12 px of the previous mark's (sorted top to bottom)
words      a line split where the gap to the next mark passes --gap px (word spaces in the plates run 8-10 px, letter
           gaps 1-4 px at a 20 px cap height)
fragments  a word split round its descenders: a mark reaching 2.5 px below the line's baseline (y, g, p, q, j, commas)
           stands alone, so every fragment fits its own ink box and a stand-in face's descender depth never moves the
           x-height (disc-bites split "Popular" by hand the same way)
marks      every mark's box in the word, left to right (set a date digit by digit: Arial's tabular 1 sits wide in its cell)
Prints per line its baseline and per word its fragment count, to check against the text written in make.mjs.
"""
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools"))
import boxes as bx  # noqa: E402


def union(ms):
    return [round(min(m["box"][0] for m in ms), 2), round(min(m["box"][1] for m in ms), 2),
            round(max(m["box"][2] for m in ms), 2), round(max(m["box"][3] for m in ms), 2)]


def caption(ref, region, gap=6.0, dark=False):
    _, g = bx.load(ref)
    marks = bx.boxes(g, region, dark, 4)
    marks.sort(key=lambda m: (m["box"][1] + m["box"][3]) / 2)
    lines, cur = [], [marks[0]]
    for m in marks[1:]:
        if (m["box"][1] + m["box"][3]) / 2 - (cur[-1]["box"][1] + cur[-1]["box"][3]) / 2 > 12:
            lines.append(cur)
            cur = [m]
        else:
            cur.append(m)
    lines.append(cur)
    out = []
    for ln in lines:
        ln.sort(key=lambda m: m["box"][0])
        big = [m["box"][3] for m in ln if m["box"][3] - m["box"][1] > 0.55 * max(n["box"][3] - n["box"][1] for n in ln)]
        base = float(np.median(big))
        words, cur, right = [], [ln[0]], ln[0]["box"][2]
        for m in ln[1:]:
            if m["box"][0] - right > gap:
                words.append(cur)
                cur = []
            cur.append(m)
            right = max(right, m["box"][2])
        words.append(cur)
        wl = []
        for wd in words:
            frags, run = [], []
            for m in wd:
                if m["box"][3] > base + 2.5:
                    if run:
                        frags.append({"box": union(run), "desc": False})
                        run = []
                    frags.append({"box": union([m]), "desc": True})
                else:
                    run.append(m)
            if run:
                frags.append({"box": union(run), "desc": False})
            wl.append({"box": union(wd), "frags": frags, "marks": [m["box"] for m in wd]})
        out.append({"baseline": round(base, 2), "words": wl})
    return out


if __name__ == "__main__":
    argv = sys.argv[1:]
    if len(argv) < 6:
        raise SystemExit(__doc__)
    gap = float(argv[argv.index("--gap") + 1]) if "--gap" in argv else 6.0
    region = tuple(int(float(v)) for v in argv[1:5])
    lines = caption(argv[0], region, gap, "--dark" in argv)
    Path(argv[5]).write_text(json.dumps({"ref": argv[0], "region": list(region), "lines": lines}, indent=1), encoding="utf-8")
    for ln in lines:
        print("baseline", ln["baseline"], " words", len(ln["words"]), " fragments per word", [len(w["frags"]) for w in ln["words"]],
              " marks per word", [len(w["marks"]) for w in ln["words"]])
