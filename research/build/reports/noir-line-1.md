# noir-line-1: wave 1, noir line (3 references)

Build bot noir-line-1, 2026-11-08, about 55 minutes of work in the boxes (00:12–00:59 local) plus reading. Three references,
three result files in `research/build/results/`, one template and one plugin added, three library notes. No shell-guard
refusal, no GPU budget hit; every capture waited its turn on the lock (one wait, behind dust-smoke-1).

| reference | predicted | reached by eye | compare.py | rounds / minutes | piece |
|---|---|---|---|---|---|
| arena-841677 (swaying rings) | now, 94 | **94** | 0.984 (template as is: 0.983) | 3 / 14 | `sketches/line-geometry/841677-ring-wave` |
| arena-14255254 (particle strand ring) | close, 65 | **68** | 0.890 | 8 / 19 | `sketches/particle-matter/14255254-strand-ring` |
| arena-1417254 (conference diagram, hulls) | partly, 55 | **60** | 0.925 | 3 / 20 (plugin included) | `sketches/score-diagram/1417254-hull-diagram` |

## arena-841677: reuse (now 94 → 94)
- **Reused** `templates/ring-wave` with `recipes.mjs new`: 0.983 on the first capture, as recorded.
- Its one known error (the outer five rings' sway extrapolated) I measured instead: `measure_rings.py` (CPU, in the piece)
  takes every ring's centre on the row through the centre in all 30 frames (the outer rings resolve; the rim band's outer
  edges give the last ring) and fits `dx + A cos(TAU (phase − lag))`. With the measured tables and the template's
  `sway: 0.85`: 0.984, and the region map flags no cell (the template flags the right rim).
- **Found on the way**: the reference's rings are not moved rigidly. The sway shrinks away from the centre row as
  `cos(h / 128.5)` (0.97 at 30 px, 0.89 at 60, 0.76 at 90, 0.59 at 120, the same for every ring), which is why the
  template's 0.85 works; `sway: 1` matches the centre row exactly and loses motion (0.902) and overall (0.978).
- **Made**: no template (the same look as ring-wave, +0.001); `library/notes/templates/ring-wave.md` with the measured
  tables and the finding. Gap: per-point displacement of a stroke (3 points).

## arena-14255254: a new template (close 65 → 68)
- **Searches** (4) found the ring emitter, colour rules and trail fields, but no colour along a strokes path; ring-ink
  (the verdict's start) is a dust ring whose trail field keeps one channel.
- **Built**: the strands as strokes paths computed on the CPU by `make.mjs` (seeded): each a particle carried clockwise
  round the ring inside a band whose outer and inner edges per 15° were measured off the reference (`ring_profile.py`:
  r_p90 / r_p10 of lit pixels, plus luma p90 and hue per sector), its lane a smooth per-strand noise through the normal CDF,
  loops and inward hooks on a few, **a colour per point** (strokes paths take `colors`, one per point) from a blue and a
  cyan ramp over the angle travelled, per-strand shift, a brightness envelope fitted per sector. Strokes into a layer,
  shown, blurred and added back (each strand's halo), mirrored at the floor line into a dimmed blurred layer (the
  reflection), a weak wide bloom, tonemap none.
- Rounds: milky 1st capture (6-level bloom at 0.55 + AgX) → 0.777 → 0.754 → 0.837 → 0.872 → 0.876 → **0.892** → 0.890 (kept
  for redder lower-left strands and a stronger floor). The per-sector profile drove every step.
- **Made**: `templates/strand-ring` (`recipes/particle-matter/strand-ring.json`, with `strand-ring/make.mjs` and
  `ring_profile.py`; `recipes.mjs check` passes), notes `library/notes/systems/strokes.md` (per-point colours, and that
  generated paths lose them) and `library/notes/templates/ring-ink.md` (not a start for thin coloured strands).
- **Gaps**: colour-along-path for *generated* paths (engine, 4 points: `collectPaths` in lib/engine/strokes.js builds a
  generator's paths without `colors`, so not even a plugin generator can colour along its paths: pass `colors: p.colors`
  there, or add a strokes `colorAlong` option); a "strand-flow" generator for long-exposure particle paths in a band (3).
  The strands are seeded, not traced: the reference's own strays (a magenta strand inside the right side, its red hooks
  and loops) land elsewhere.

## arena-1417254: a plugin (partly 55 → 60)
- **Searches** (4): circles, text, dash and arrows exist; `search "hull"` returns nothing ("no such atom, no template and
  no plugin"); no level set becomes a path anywhere.
- **Made** `plugins/generator/hull` (checked by `plugins.mjs check generator/hull --gpu`): the outline of a group of
  circles, each grown by `pad`, joined by a smooth web (`smooth` px, exponential smooth minimum), traced by marching squares
  into closed loops, clockwise and starting at their top (a label on `points[0]`); `hullContours()` is exported for code
  pieces that move the circles. Design note, 4 node tests (radius within 0.6 px, area within 1 %, joining, bounds), an
  example document. This closes the researcher's `hull-outline` gap.
- **Built**: a code piece. The nine circles were tracked through all 201 gif frames by `track.py` (CPU, in the piece): a
  ring kernel with negative side lobes (a plain ring correlation was pulled into the dense clusters), local search with a
  velocity guess, lost tracks re-found by the ring's ink coverage, then names re-assigned by label appearance (templates
  from the first 25 frames, Hungarian per frame, a switching cost). Circles and labels move as strokes items (motion only),
  each group's hull, label and the dotted arrows are rebuilt every frame from `hullContours`. Captured 0:120 (the cap).
- Compare 0.927 (plain tracks) / **0.925** (re-named, region 0.839): kept for the names. Frame by frame the circles sit
  where the reference's do; names right at frames 60 / 90 / 200: 4 / 7 / 6 of 9.
- **Gaps**: identity through close passes (motion-tracking, 6 points: needs clean label templates per element, ideally a
  `boxes.py track`); hull dashes crawl as the outline changes (compare calls ours "flicker", the reference "translate");
  a document cannot rebuild a generator per frame (the piece is code because of that); group members and the eight
  arrows are read by eye.

## The lane's lessons
- **What carried the batch**: the strokes system did everything visible in all three pieces: ring-wave's per-path motion
  (`each`, `per`), per-point colours, dashes, text in the architect style, items that move without rebuilding, `set({
  paths })` for geometry that changes each frame. The finishing that mattered: `posterize` (rings), the layer + finish
  pattern (a halo and a floor reflection without a new pass), and leaving AgX and strong bloom off for saturated lines.
- **Measuring by script was the multiplier** in every reference: a 60–150 line CPU script in the piece folder that reads
  the reference (ring centres per frame, the band and luma per sector, circle tracks) turned guesses into tables and each
  round into a targeted change. For noir line (thin lines on black) this is cheap and exact.
- **What misled me, and the notes left**:
  - ring-wave's note says its amplitudes "ran 15 % high"; they do not on the row they were measured on, the rings bend
    (note: `library/notes/templates/ring-wave.md`).
  - the verdict's route for arena-14255254 (trailField deposit) and ring-ink as its start lose the colour and the line
    quality (note: `library/notes/templates/ring-ink.md`).
  - a generator plugin cannot colour along its paths (note: `library/notes/systems/strokes.md`).
  - the reference's `frames/` folder holds 13 samples, not the gif's first frames: extract the gif's own frames to measure.
- **Manual lines unclear or wrong** (for the integrator):
  - "Strokes: drawn lines" never mentions per-point `colors` on a path item (it works: `{ "points": [...], "colors":
    [...] }`); it should, with the caveat that generated paths drop them.
  - The plugin scaffold's example for a generator (`tools/plugins.mjs new generator/…`) puts the generator in `"paths"`;
    it belongs in `"generate"` (I fixed my example by hand).
  - compare.py's sheet samples each sequence over its own length: with the 120-frame cap on a 201-frame gif, the reference
    and our panels show different moments (the metrics pair frames by index; the picture does not).
  - The brief's loop step 1 ("look at … a gif's frames/") reads as if frames/ were the gif's frames in order.
- **Predictions**: the reuse path held exactly (94 → 94); the close and partly references beat their predictions by a few
  points each (65 → 68, 55 → 60) once their measured tables were in place, and both left a reusable piece in the library.
