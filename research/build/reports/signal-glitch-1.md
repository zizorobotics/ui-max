# signal-glitch-1: wave 1, signal & glitch

Bot `signal-glitch-1`, 2026-11-08. Batch: arena-999878, arena-6319988 (`research/build/lanes/signal-glitch.json`, orders 1-2).
Results: `research/build/results/arena-999878.json`, `arena-6319988.json`. Nothing committed (git read-only).

| reference | verdict, expected | by eye | compare.py (overall / region) | rounds | minutes | made |
|---|---|---|---|---|---|---|
| arena-999878 (glitched band loop, 60 frames) | close, 64 | **55** | 0.693 / 0.000 | 3 | 65 | template `band-stairs`, note `passes/gradientMap` |
| arena-6319988 (tower facades photo) | partly, 57 | **52** | 0.729 / 0.455 | 3 | 35 | template `tower-screen` |

Both under their prediction. No plugins: in both cases the core process fit the foundation or a piece shader. My reasons
are in each section below.

## arena-999878: `sketches/glitch-signal/999878-band-stairs`
- **What it is**: a square of soft lavender and violet-black horizontal bands cut by vertical strips, each strip showing
  the bands at another height; staircase edges where strips meet, a few white hairlines, olive in the dark bands.
- **Measured before building** (the gif's 60 frames extracted into `ref/`, scripts in `work/`): the clip *rises* 1-3 px a
  frame (faster after frame 40), not sinks as the verdict says. The gif loops seamlessly in every column. Columns cut in
  clusters at frames 2-3, 15-17, 32-33, 37-38 and 55-58 (a per-column frame-to-frame shift table). A band has a long
  graded top (black → olive → navy → blue → periwinkle → lavender-white) and a hard white bottom.
- **Built**: one `shader` system (`bands.wgsl`) and the foundation's `gradientMap` and `silver`.
  - The clip is grey bands along `u = y + rise(tau)`, where rise is an eased sawtooth of R px a loop.
  - Each pixel reads the clip at its strip's time. The strip layout is a bounded walk over hashed segments: plateaus are
    wide strips with one delay; ramps are staircases that climb left to right. Delay levels wrap mod Q (the snap back).
  - Five epochs at the measured cut frames re-roll the layout, and each cut sweeps across the frame over a few frames.
  - Hairlines sit on some seams. A `gradientMap` with gamma 2.2 paints the grey with stops measured off the gif.
  - No frame history is needed, because the source is procedural.
- **Rounds**: 0.613 (blur before the map: soft edges 0.41 vs 0.86, too much white, small strip offsets) → 0.681 (no
  blur, periwinkle plateau, olive tail) → 0.693 (larger rise, fewer steps per ramp, bands moved down so the top stays dark).
- **Reached 55**: the process and palette are there. The ramps are coarser and more regular than the gif's, hairlines are
  fewer, and the black blocks lack their soft left sides. The composition differs: the gif keeps a dark block left of
  centre for most of the loop, which a hashed layout does not place (region 0.0).
- **Gaps**:
  - `layer-slices`: strips at their own delay over a layer or footage. Here the delay lives inside the clip shader;
    `strip()` is the layout to lift into a plugin when a footage-like source needs it.
  - `event-transcription`: a tool that finds seams and cut frames. The five epochs took a hand-made shift table.
  - Composition placement.
- **Why no plugin**: the gap tag `layer-slices` names this, but what I wrote evaluates a procedural clip per strip. It is
  not an effect over a layer, so a plugin of it would not serve the tag's need (cut a layer or footage into strips). The
  template carries the layout code for the next bot (`recipes/glitch-signal/band-stairs/bands.wgsl`, `strip()`); arena-1005854
  (strips of a turning bust at their own delay) can reuse it as is, with its own `clip()`.

## arena-6319988: `sketches/glitch-signal/6319988-tower-screen`
- **What it is**: a long-lens photo of tower facades edge to edge, pink above and sea-green below at a different height
  on each tower, with thousands of windows, red balcony slots and a dark shaft.
- **Measured**:
  - A column profile (pinkness R−G per 8 px band, smoothed over 12 rows) gave about 35 columns with their split heights.
  - The darkest and lightest fifth of each region separated glass from wall colours.
  - A row autocorrelation gave floor pitches of 15-17 px on near and far towers alike.
  - The photo shows buildings, not people or products, so measured geometry is used and recorded in `source`. No pixels
    of the photo are copied.
- **Built**: pure `shape` data, written by a generator (`work/build.py`) from the tower table. Per tower:
  - the wall as two boxes, pink to the split and green below;
  - the frames as one pale box on a `repeat` grid at the floor pitch;
  - the glass as **one grid per pane position**, so mullions stay centred (a half-pitch grid puts them off centre);
  - a random glass palette (dark, teal, a few pale) and a sill-shadow grid.
  Slots are dark boxes with ledge grids. Post: blur 0.25, grade saturation 1.2, light mono silver, light vignette.
- **Rounds**: 0.641 (walls too light; silver 0.35 buried the windows: the trace's "grain" is the window texture) →
  0.655 (frames, panes, sills; region 0.09 → 0.32) → 0.729 (one grid per pane, darker and taller panes; region 0.455).
- **Reached 52**: the composition is the photo's: towers, splits, slots and the shaft sit where they are. The facades read
  drawn: no depth haze between near and far towers, the near towers' white frames too weak, corners not lit, no balconies
  or AC units.
- **Gaps**:
  - `photo-content`: depth and irregularity.
  - `measure-many`: a boxes.py `columns` mode would replace my profile script.
- **Why no plugin**: the foundation's `shape` repeat grids carried everything.

## Lane lessons
- **What carried the batch**:
  - `systems/shader` (inline WGSL, with bounded loops over hashed segments);
  - `passes/gradientMap` (a grey source painted by measured stops);
  - `systems/shape` repeat grids with `paletteBy: random`;
  - my own measuring scripts: frame extraction, a column-over-time image, a per-column shift table, a column colour
    profile.
  The lane's two templates (`noise-smear`, `noise-drag`) were not near either reference.
- **What misled**:
  - The verdict for 999878 says the bands sink (they rise) and asks for a blur 1.2. The edges are hard (trace hardness
    0.86); the blur cost round 1's edges.
  - The trace for 999878 reports 15 "staves": these are band edges.
  - For 6319988, compare's grain and ink deltas keep asking for more silver and less ink: they measure the window cells,
    not film grain.
  - Note left: `library/notes/passes/gradientMap.md`. The pass reads sRGB luma, so a shader's grey lands at `srgb(g)`;
    gamma 2.2 makes the stop positions the shader's grey. It also covers the 8-stop limit and when to skip the blur.
- **Manual lines unclear or wrong**:
  - The repeat block in "Shapes" says `grid: [cols, rows], gap`. In shapes.js `gap` is the step between copies (the
    pitch), not the space between them; a line saying so would save a round.
  - Neither the brief nor the manual says that `analyze.py` writes `trace.json` into `collection/`, which the brief calls
    read-only. I ran it as the loop says; the two traces it wrote are there (`999878-…/trace.json`, `6319988-…/trace.json`).
  - The brief's 30-minute box does not fit a gif whose motion has to be decoded before the first capture. 999878 took
    65 minutes, most of it measuring.
- **Rule slips**: one shell-guard refusal. A `printf` writing `sketch.js` was refused because its text held the relative
  import path. Per the brief I did not retry it; the file was written with the Write tool. No GPU budget errors. Captures:
  6 in all, one at a time.
