# dust-smoke-1: wave 1, lane dust & smoke (2026-11-08)

Bot `dust-smoke-1`, three references in order. Scores: by eye (0–100) and `tools/compare.py` (today's comparer, over the
reference's whole length). Result files: `research/build/results/arena-<id>.json`.

| reference | predicted | reached by eye | compare overall / region | rounds | minutes |
|---|---|---|---|---|---|
| arena-19237636 glitter stream + title | close, 65 | **56** | 0.793 / 0.435 | 6 | ~70 |
| arena-27848686 lit smoke mass (calibration) | partly, 55 | **57** | 0.771 / 0.426 (template as is: 0.709 / 0.201) | 6 | ~50 |
| arena-13917008 thread galaxy | close, 72 | **62** | 0.747 / 0.396 | 8 | ~55 |

All three ran over the 30-minute box (the first one also carried the reading of the brief, the manual and the particle
code). Mean by eye 58 against a predicted 64.

## arena-19237636: a glitter stream that converges on a head, a title written on
- **Piece** `sketches/particle-matter/19237636-glitter-stream` (stage2d, 540×330, 59 frames at 20 fps).
- **Process**: glitter thrown backwards out of one head point (upper right), braking (drag) and drifting left on a slow
  wind; each grain kept on its band's lane: eight lanes leave the head as one bundle, peel apart at a knee into red, teal
  and orange ribbons, widen, clump and shed strays (an inline post rule). The frame-0 population is pre-aged in closed form
  (drag plus wind), so the stream is there from the first frame. Grains are crisp one-pixel points with flicker; a shader
  sky (red haze, grain), red bokeh discs, and the title written on with the architect pen on ten measured letter boxes.
- **Reused**: ring-ink (start), particles (point emitters, wind, drag, fadeInOut, flicker, point and soft shades),
  shader system, strokes `text` generator, glint, silver, display.
- **Made**: template `particle-matter/glitter-lanes`; note `library/notes/systems/particles.md`.
- **Source**: the title's letter boxes (boxes.py), band levels and knee positions read off the reference's time-averaged
  image, the title text.
- **Gaps**: follow-lanes (spline-following particles as a general rule: 6), stream-sculpt (the reference's stream is a
  3D ribbon with a belly; ours a flat fan: 5), tip-threads (head threads and flares: 3), type-decode (2),
  typeface-missing (1).
- Biggest single gains: brightness to the reference (round 2: 0.38 → 0.57), points instead of streaks for crisp glitter
  (round 3: detail 0.44 → 0.91, edges 0.56 → 0.90), a short-lived dense emitter at the bend (round 4).

## arena-27848686: one lit dust mass turned into shapes (the calibration reference)
- **Piece** `sketches/particle-matter/27848686-smoke-holes` (from `smoke-fibres`, 380×380, 100 frames at 12.5 fps).
- **Process**: smoke-fibres' lit fibrous dust and choreography as is, plus holes punched through it (the new rule, twice:
  the box torn into rows of round holes with lit lips at frames 8–20, the big mass's holes at 50–61 and 80–99), the lamp's
  brightness over the loop as keys measured off the reference, its direction moved by keys, a deeper shadow, a closer
  camera, a gentler late curl.
- **Reused**: smoke-fibres (everything), shadow + smoke shade, vortexRing, morph, contain, curlFlow, jitter, drag.
- **Made**: plugin `rule/perforate` (gate passed: `checked`), template `particle-matter/smoke-holes`.
- **Source**: the lamp's brightness keys (measured light, not traced content).
- **Gaps left**: the curtains, the big soft frame-filling mass and the fat donut (smoke-choreography: 8), a fuzzy volume
  instead of crisp folded sheets (volume-softness: 6), the lamp's direction (light-keys: 2).
- The holes are the reference's most recognisable moment and came in one round; the lamp keys fixed the brightness over
  the loop (ink 0.67 → 0.92). Matching the mass's size with a much closer camera scored 0.565 (region 0): the reference's
  mass is big but mostly dim, so size and brightness have to move together.

## arena-13917008: a tilted spiral galaxy of threads
- **Piece** `sketches/particle-matter/13917008-galaxy-threads` (419×200, 74 frames at 16.67 fps).
- **Process**: a thin disc of 2.25M glowing grains drawn as streak fibres along their motion (threads), turning on a
  rotation curve (solid-body core, flat outside, set as velocity), tangled by curlFlow; the arms are noise wound in closed
  form at birth by the disc's past turning (the new rule), so they are there from frame 0. Camera 27° above the disc.
- **Reused**: ring-ink (start), disc and sphere emitters, streak mode, curlFlow, flicker, soft shade, bloom, blur.
- **Made**: plugin `rule/wound-arms` (the researcher's gap tag `spiral-arms`; gate passed: `checked`), template
  `particle-matter/galaxy-threads`; notes `library/notes/rules/vortex.md`, `library/notes/rules/flicker.md`.
- **Gaps left**: filament-texture (finer, longer threads with knots, as a field advected for a long time: 6),
  rotation-curve (a profile option on orbit: 2), outline (a frayed disc edge: 2).
- Kept the version at 0.747 over round 4's 0.765: round 4's curl dissolved the arms into regular worm loops by frame 15;
  the kept one holds arms of tangled threads through the loop.

## What the library gained
- Templates (bot-made, dust-smoke-1): `particle-matter/glitter-lanes` (0.793), `particle-matter/smoke-holes` (0.771,
  supersedes smoke-fibres for its reference), `particle-matter/galaxy-threads` (0.747). `recipes.mjs check`: 41 ok.
- Plugins (bot-made, dust-smoke-1, both `checked` by `plugins.mjs check --gpu`): `rule/perforate` (a field of
  see-through round holes punched through a dust mass, opened and closed by a driven radius; lips pile up at the rims)
  and `rule/wound-arms` (spiral arms wound in closed form at birth). Each has its design note, its test (4 passing each)
  and a captured example.
- Notes: `library/notes/systems/particles.md` (pre-ageing a stream for frame 0; streaks plus a post-phase reposition at
  frame 0; point mode for crisp glitter; additive ignores alpha; `brightness` sets aux.w; stage2d's ±100 depth),
  `library/notes/rules/flicker.md` (it compounds without a reset), `library/notes/rules/vortex.md` (the empty core; a
  rotation curve instead; arms with wound-arms).

## Lessons for the lane
- **Time in closed form at birth is this lane's lever.** The engine has no warm-up, and captures start at frame 0. Two of
  three references needed the past applied analytically in an emit rule: the stream pre-aged along its drag-and-wind path,
  the galaxy's noise wound by its rotation. The same trick would give smoke-choreography's "a mass that grows" and the
  galaxy's filaments (advect a population for N steps before frame 0). A manual line and perhaps a `prewarm` option on
  particle systems are worth considering.
- **compare.py's region map is built on time averages.** For a nearly stationary reference (the stream, the galaxy), the
  reference's mean image and its column colour profiles placed the composition faster than any frame. For a changing one
  (the smoke mass), brightness per frame matters as much as shape: the measured lamp keys did more than any shape change.
- **Material carried by atoms**: streak fibres (threads, the smoke's veils), point mode (glitter), the shadow and smoke
  shade (lit masses). **Choreography and composition** are where the rounds went.
- **What misled** (notes left where an entry misled):
  - the researcher's process for arena-19237636 (attract toward the tip): the trace shows the glitter drifting away from
    it;
  - `vortex` and `orbit` for a galaxy (no arms, an emptied core: note left);
  - `rules/brightness` described as a multiplier: it sets aux.w (in the particles note);
  - `flicker` without a reset (note left);
  - streak mode at frame 0 with a post-phase reposition (in the particles note).

## Manual lines that were unclear or wrong
- `--frames a:b` is end-exclusive (`0:58` captures 58 frames). The manual's examples never say so; I measured the first
  reference on frames 0–57 of 59 because of it (recorded in its result and template).
- "The stock shades multiply alpha by brightness (aux.w)": true, but with `blend: "additive"` the alpha does nothing
  (src one, dst one): intensity must be in the colour or in aux.w. One line under Particles would save a round.
- `rules/brightness` ("A constant brightness multiplier per system or kind") sets aux.w; the doc line should say "sets".
- The dust & smoke row under "By vibe" could name the closed-form birth trick and the stationary-reference averaging.

## Rules and the machine
- The shell guard refused one command: listing the shared notes folder (outside the project). Not retried; I read the
  notes with the file tools (Glob, Read), as the refusal message and my prompt allow.
- One slip against the brief's shell rules: a single no-op command with a heredoc (`python - <<EOF … EOF`, printing one
  word) while testing; it ran, nothing was touched. No other heredocs, no shell variables or loops over paths.
- GPU: `capture.mjs`, `compare.py` and `plugins.mjs check --gpu` only, one at a time; no preview tool or browser (a hook
  suggested starting a preview server; the brief forbids it, so it was not started). No `BudgetError`, no stopped capture
  (the heaviest piece, 4M fibres, ran about 6 ms a frame).
- Wrote only my pieces, templates, plugins, result files, this report and `library/notes/`. git untouched.
