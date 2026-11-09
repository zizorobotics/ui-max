# signal-glitch-2: shift 2, signal & glitch

Bot `signal-glitch-2`, 2026-11-09, 17:27 to 18:20 by the clock. Batch: arena-1513761, arena-263741, arena-3900170, arena-859600
(`research/build/lanes/signal-glitch.json`, `wave2`). Results: `research/build/results/arena-<id>.json` for all four.
Nothing committed (git read-only).

| reference | verdict, expected | by eye | compare.py (overall / region) | rounds | minutes | made |
|---|---|---|---|---|---|---|
| arena-1513761 (cyan dash bands, 90 frames) | close, 66 | **68** | 0.863 / 0.804 | 8 | 16 | template `dash-fray`, note `systems/shader` |
| arena-263741 (diagonal streak still) | close, 66 | **63** | 0.785 / 0.374 | 5 | 4 | note `templates/noise-smear` |
| arena-3900170 (CRT rainbow swirl, 39 frames) | close, 62 | **70** | 0.866 / 0.771 | 6 | 18 | template `crt-swirl` |
| arena-859600 (window trails, 68 frames) | close, 62 | **55** | 0.787 / 0.482 | 4 | 7 | template `window-trails` (fourth-wall) |

Two above their prediction, two below. No plugins: each core process sat in one `shader` system inside its piece. The
reasons are under each reference. Minutes are box start to box end by `date`. The template saves and result files came
after each box.

## arena-1513761: `sketches/glitch-signal/1513761-dash-fray`
- **What it is**: four bands of glowing cyan dashes on black, like a text-mode screen, sliding down; each band's lower
  rows come loose into wavy threads.
- **Measured** (the 90 frames extracted into `ref/`, scripts in `work/`):
  - The rows never move. A column-over-time image shows horizontal lines inside the moving bands, so the lattice is a
    fixed screen and only the lit field moves.
  - A parabola fit on row-profile maxima gave the row pitch 3.578 px and its phase (coherence 0.98).
  - Dash maxima along rows gave the dash pitch 5.436 px, with each row a quarter pitch to the right of the last (a
    diagonal lattice; the trace's "5.05 px cell at -45°").
  - The same rows 30 frames apart showed the lattice sliding one pitch per loop.
  - Band edges were measured every 3 frames and tracked into five slots.
- **Built**: one `shader` (`dash.wgsl`), then blur 0.25, bloom and a cyan `gradientMap`.
  - Each slot's (top, bottom) is a keys driver; slot s at t = 1 equals slot s + 1 at t = 0, so the loop closes by
    construction.
  - Every per-band noise reads the band's age (slot + phase), never the slot, so the seam stays clean.
  - Ragged tops with a bright lip; loose rows hang at m·py + c·(m·py)² below the bottom, wave by a noise that grows with
    depth, keep runs of dashes and dim.
- **Rounds**:
  - 0.709: unlit cells and glow too bright.
  - 0.730, 0.594, 0.672: region swung 0.35, 0.07, 0.09 with the mean luma.
  - 0.732: thin dashes.
  - 0.715: rows fixed half a pixel down; blur 0.5 too soft.
  - 0.862: blur 0.25, mean luma 0.276 against 0.274.
  - 0.863: the entering band kept above the screen until it shows, sparser threads, the lip.
- **Reached 68**: the bands sit and breathe where the gif's do, and the screen, glow and cyan are its own. Our band edges
  are straighter and the threads more uniform than the gif's, which peel off the bands' lower rows.
- **Gaps**:
  - `cell-glyph-screen` and `row-fray`: met inline (`dashAt`, `frayAt`).
  - `event-transcription`: the band tracker in `work/build.py` would serve every scrolling-band gif.
- **Why no plugin**: a finishing step "a layer's tone through a measured dash lattice" would serve the bands but not the
  loose threads, which leave the lattice. The template carries both.

## arena-263741: `sketches/glitch-signal/263741-streak-field`
- **What it is**: diagonal streaks of olive, teal, blue and purple under white grain, a band of crisp dots down the
  centre, and folded seams.
- **Started from `noise-smear`**, which was built for this reference (baseline here 0.780 / region 0.314).
- **Added: colour placement as a measured table.**
  - Along the slant, `x0 = x + 0.27 y` is constant along a streak, so the reference's mean colour in 24 bins across x0
    by 2 bands down is the field the streaks carry.
  - The dot palette rule reads the table bilinearly from a local array built from 48 `vec3` params (an inline rule may
    index its own array, never a uniform vector).
  - The table was calibrated twice per bin against the capture (`work/palette.py calib`).
  - Also: a denser band of smaller dots with fewer accents, silver 0.9, saturation 1.6.
- **Rounds**:
  - Template 0.780 / 0.314.
  - Table 0.650 / 0 (too dark: dots cover only part of the field).
  - Calibrated 0.779 / 0.376.
  - Lighter grain 0.700 / 0.357.
  - Grain back, band, recalibrated 0.785 / 0.374.
  - Seven captures in all; two only fed the calibration.
- **Reached 63**: the colour reads more like the reference than the template's grey, and the band is closer. The seams
  are still cracks where the reference has rainbow S-folds, and the streaks are stringier.
- **Gaps**:
  - `drag-seam-folds`: tears with a bend and a hue ramp on the lip.
  - `colour-placement`: partly met; a per-bin mean cannot hold saturation, so a table of hue shares per bin would.
  - `streak-softness`.
- **No template**: the look is noise-smear's. The trick is in `library/notes/templates/noise-smear.md`.

## arena-3900170: `sketches/glitch-signal/3900170-crt-swirl`
- **What it is**: a CRT showing a rainbow swirl under fingerprint ridges, the colours cycling.
- **Measured first** (`work/stable.py`): the residual `hue_f - hue_0 + f/N` over saturated pixels showed one field
  cycling in place.
  - It does not turn: the best rotation of frame 0 was 0° in every frame.
  - One rainbow turn per loop, up to 0.12 turns uneven.
  - It deforms mid-loop (spread up to 0.31 turns).
  - On a ring round the centre the hue spans only half the circle, so the verdict's conic recipe does not fit.
- **Built**: one `shader` (`swirl.wgsl`) over four coarse field keys (frames 0, 10, 21, 30) as PNGs loaded with
  `srgb: false`.
  - Each key stores the hue as a vector scaled by saturation (r, g) and the value (b).
  - Each key's hue is turned to now by the cycle since its frame and blended by hat weights (a `vec4` keys driver), so
    hues never fade through grey.
  - Ridges: lines 7.5 px apart in a frame twisted about the centre, broken into pieces, washing to white on the crests,
    inside a tube with its own corner radii.
- **Rounds**:
  - Three failed captures first: my own `const TAU` (the library defines it), then a wrapped keys driver with a key at
    t = 1.
  - 0.630 / 0.046 (dark).
  - 0.648 / 0.273.
  - 0.727 / 0.422 (a second key).
  - 0.812 / 0.560.
  - 0.860 / 0.696 (four keys, fixed ridge tilt).
  - 0.866 / 0.771.
- **Reached 70**: the composition, the cycle and the tube are the gif's at every frame. The ridges are more regular than
  its fingerprint.
- **Gaps**:
  - `line-field-texture`: ridges that bend into the swirl and vary in pitch.
  - `spiral-gradient`: met by measured content, not by a process.
  - A colour-field-keys idea: keys blended as hue vectors, as data.
- **Why no plugin**: one shader; the template holds the field keys and the code.

## arena-859600: `sketches/fourth-wall/859600-window-trails`
- **What it is**: footage of a screen where one window dragged round a loop has left hundreds of copies, stacking into a
  twisted ring.
- **Measured** (`work/pane.py`, `ring.py`):
  - The newest copy, tracked by its black pane, moves anticlockwise along the top arc (a fifth of a lap in 66 frames),
    then jumps back.
  - The ring-wide frame differences are the hand-held camera, not the stack.
  - The path came from the ring's inner edge plus half the window.
- **Built**: one `shader` (`trails.wgsl`), with no persistent layer.
  - A lap of copies sits at fixed places round the path, and each pixel takes the most recent copy covering it: the live
    window, then back one lap, in a bounded loop with an early exit.
  - Which edge of the older copies shows follows from the drag direction alone.
  - `paced()` spaces the copies by the drag's pace, so the panes show as slivers along the bottom.
  - A stand-in editor sits behind.
- **Rounds**:
  - 0.687 / 0.227 (ring too tall, too soft).
  - 0.762 / 0.413 (path refitted).
  - 0.759 / 0.445 (the polar superellipse: the |cos|^(2/n) form spread the copies at the axes).
  - 0.787 / 0.482 (pace).
- **Reached 55**: the stack, the gliding newest window, the editor and the grey are there. The ribbon's twist differs: its
  right side shows the copies' bottom edges where the gif shows vertical slivers, the inner wall at the lower left is
  missing, and the camera's flicker is absent (motion 0.30).
- **Gaps**:
  - `object-track`: reading the hidden copies' path and pace from the stripes.
  - `camera-flicker`.
  - `persistent-layer`: needed only when the path has no closed form.
  - `tiny-writing`.

## Lane lessons
- **What carried the batch**:
  - `systems/shader` in all four (inline WGSL with bounded loops and early exits).
  - Keys drivers carrying measurements: band slots as `vec2` keys, the hue cycle, `vec4` hat weights.
  - Document `images` as data (`srgb: false`).
  - `passes/gradientMap` again (gamma 2.2, my shift-1 note), and the noise-smear template.
  - Above all my own measuring scripts, written before any capture:
    - frame extraction and column-over-time images;
    - lattice fits by parabola peaks and circular coherence;
    - band tracking into slots;
    - the residual-hue test of "one field cycling";
    - pane tracking by the darkest square.
- **New library entries not used**: `effect/weave-screen` (an 8 × 8 woven screen, not dash cells) and `effect/scan-grain`
  were checked; no other new plugin was near these four.
- **What misled**:
  - The verdicts' procedural recipes:
    - 3900170's conic hue does not fit the measured half-circle swirl.
    - 1513761's "rows ~4 px, cells ~6 × 3" missed the diagonal lattice.
    - 859600's "the stack changes every frame" is the camera.
  - My own local tilt measurement on 3900170 led to a ridge spin that the reference does not have.
- **Notes left**:
  - `library/notes/systems/shader.md`:
    - `TAU`/`PI` are already defined;
    - wrapped keys must not have a key at t = 1;
    - `i.pos.xy` is the pixel centre (+0.5 on measured phases);
    - tone first when region swings;
    - coarse fields as data.
  - `library/notes/templates/noise-smear.md`: the colour table and its calibration.
- **Manual lines unclear or missing**:
  - A WGSL compile error in a capture shows only `Waiting failed: 120000ms exceeded`, with no page error; a line saying so
    (and that the library defines `TAU`) would save two captures.
  - The keys `wrap` rule (no key at t = 1) is not in the Drivers section.
  - `"images": { "name": { "url", "srgb": false } }` for data maps is only in `lib/engine/image.js`'s header.
  - On a dark-ground piece compare's region follows mean luma closely (0.67 → 0.07 → 0.80 as the mean went 0.30 → 0.17
    → 0.276 against 0.274).
- **The lane file**: it carried `wave2` with this batch, but I found no "Shift 1" note in it, and my batch's
  `start_from` lists were unchanged (1513761's empty). The manual's signal & glitch row did carry shift 1's templates.
- **Rule slips**: one shell-guard refusal, and no GPU budget errors.
  - At the very end, a final check looped over the four piece folders with a shell variable in the path (to print each
    `piece.json` label and count the renders). The guard refused it, rightly: the brief forbids loops and variables over
    paths. Per the brief I did not retry or work around it, and the check was skipped. Each label was written by the
    piece's own build or label script, and each compare ran on that folder's renders.
  - 28 captures, one at a time; three failed on my own WGSL and driver errors before rendering.
  - `analyze.py` was not run: every reference already had its `trace.json` beside it from the research, and I measured
    from the frames directly.
