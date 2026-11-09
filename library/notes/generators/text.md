# text: many turned labels, and a captured hand's broken letters (paper-ink-1, 2026-11-08)

Two tricks from arena-6854185 (the 1957 Disney chart: 47 phrases lettered along arrows at every angle).

1. **Measuring turned phrases fast.** `sketches/score-diagram/6854185-disney-chart/measure.py` reads `phrases.json`
   (`{ "text", "from": [x, y], "to": [x, y] }`, the run's first and last letter read off a gridded crop by eye, a few px is
   enough) and snaps each phrase to the lettering marks (ink components under 15 px) in a corridor along from → to: their
   principal axis gives the `angle`, their corners projected on it give the **unturned** box centred where the phrase sits,
   exactly what a `text` item takes with `box` + `angle`. 47 phrases took ~5 minutes; a numbered sheet shows every box.
   Keep the box height fixed at the hand's cap + pen (12.4 px here) and the measured length: marks from crossing arrows
   inflate the measured height. Set `from` → `to` in reading order (a label read bottom to top runs from the bottom).
2. **A captured hand with broken letters.** `hands/tests/disney-chart.json` writes F as L, V as C, I and J as specks, K and
   L as fragments, N as H under a heavy pen, and '.' / '-' as raised dashes. Copy the hand into the piece and delete those
   entries from `letters`: the base style, set to the hand's own lines, writes them, and the rest stays the writer's
   (`build.py` there does it). Title lettering at 18-27 px cap wants pen 2.6-3.3 (4.2 for the bold TV); heavier closes the
   counters of A and R.

Arrowheads on traced lines: the ink that survives a 3 × 3 erosion of a 2 px pen is mostly heads, but thick letter parts
survive too; drop blobs inside any phrase box before laying heads (round 8 of that piece laid false heads along
FEEDS RECORD… and PUBLICIZES…).

# text: a pixel font on its monospace pitch (chrome-bevel-1, 2026-11-09)

A demoscene screen's thin pixel font (arena-32412198: 6 × 13 px capitals, 1 px stems, a 7 px pitch) is written closest by
the `architect` pen with **one `text` item per letter**, each on its own measured box `[x0 + 7i, y0, x0 + 7i + 6, y1]`
(`sketches/chrome-logo/32412198-shard-ring/measure/letters.mjs` writes them). One box for the whole word lets the pen's own
proportions decide the letter widths: the gaps wander and `stretch` 1.28-1.35 makes neighbours touch. Draw the words at
the art's size (pixelScale shows them at 2×), `width` 1, into a layer; a `shader` system then cuts the coverage to one bit
(≥ 0.45 the font's white) and takes the half-covered pixels (0.3-0.45) as the palette's lilac, which is what the original's
corner pixels are. The pen's A (pointed), N and G still differ from a square pixel font's.
