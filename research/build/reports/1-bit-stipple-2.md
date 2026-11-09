# 1-bit-stipple-2: wave 2, 1-bit & stipple (3 references)

Build bot 1-bit-stipple-2 (the second shift of the lane), 2026-11-09, 44 minutes in the boxes by the clock (17:27-17:45,
17:45-17:57, 17:58-18:12) plus reading. Three references, three result files in `research/build/results/`, three
templates added, one library note and one section in another; no plugin (the library had what the processes needed).
Every capture took the GPU lock at once; no budget hit; no shell-guard refusal this shift.

| reference | predicted | reached by eye | compare.py | rounds / minutes | piece |
|---|---|---|---|---|---|
| arena-14871647 (the 8 x 8 Bayer torus) | now, 86 | **90** | 0.936 (region 0.901) | 4 / 18 | `sketches/dither-1bit/14871647-bayer-torus` |
| arena-5966399 (the speck ring) | now, 84 | **95** (density measured as tables) | 0.977 (region 0.931) | 6 / 12 | `sketches/dither-1bit/5966399-speck-ring` |
| arena-250298 (the swelling dots) | now, 82 | **96** (borrowed: the dots' centres) | 0.982 (region 0.968) | 5 / 14 | `sketches/dither-1bit/250298-swelling-dots` |

## arena-14871647: the gif's own screen, camera and enlargement (now 86 -> 90)
- **Searches** (3 + the vibe list): `templates/dither-ring` (its own template, 0.865), `plugins/effect/pixel-upscale`,
  `passes/errorDiffuse`, `patterns/bayer`, `plugins/system/raymarch`. Built from dither-ring (`recipes.mjs new`).
- **Measured** on the gif's 54 frames: the art grid (`measure.py`, a Fourier fold of where neighbouring pixels differ:
  77 x 77 cells, pitch 7.786 x 7.7925, origin 0.243, -0.0075); the screen (`screen.py`: per symmetry and offset of the
  8 x 8 Bayer matrix, the neighbour pairs where a higher threshold is lit and a lower one dark; the standard matrix at
  offset 2, 2, which `errorDiffuse` cannot express: its lattice starts at cell 0, 0); the enlargement (the straddled
  pixels' greys match `effect/pixel-upscale`'s export tent, radius 1, within 0.01). `fit.py` renders the torus in numpy
  at every cell centre of every frame and counts agreeing cells: the template as it was 93.5 %, the light search 95.4 %,
  a perspective camera (a residual map of frame 9 showed the far side too wide) 96.8 %, the render centred half a cell up
  and left (`centre.py`) 97.5 %. Ruled out by count: other tone curves (sRGB, ambient, half-Lambert: all 96.8 %),
  anti-aliasing (+0.1 %), self-shadowing (-0.5 %), uneven frame times (the per-frame angles scatter round a uniform turn).
- **Built**: `torus.wgsl` (one sample per cell, the measured screen inline, ink or paper out) and `pixelUpscale`. Rounds
  0.865 -> 0.930 -> 0.930 -> 0.936; region 0.696 -> 0.836 -> 0.860 -> 0.901.
- **Made**: `templates/bayer-torus` (`recipes/dither-1bit/bayer-torus.json` + `bayer-torus/torus.wgsl`); notes
  `library/notes/templates/dither-ring.md` and a section in `library/notes/passes/errorDiffuse.md` (the bayer kernel
  cannot move its lattice). By eye 90: two of the six sample views (near edge-on) still shade a dark lens differently.
- **Gaps**: `screen-offset` (2), `light-fit` (1, a reusable fit of a lit primitive to a reference's cells), `render-model`
  (2: 2.5 % of cells unexplained), `upscale-softness` closed by `effect/pixel-upscale` (0).

## arena-5966399: the density as two measured factors through a fixed noise (now 84 -> 95)
- **Searches** (3 + list): `patterns/grain`, `passes/errorDiffuse` (kernel random), `templates/dither-ring`,
  `emitters/ring`, ring templates of other vibes; nothing for the ring itself.
- **Measured** (`measure.py`, `polar.py`, `noise.py`): the specks hold still (84-99.8 % of ink stays ink frame to frame:
  `animate 0`, not the verdict's `animate 1`); the ink density per frame in polar cells is a rank-one product, a radial
  profile (the same in every frame: a solid core r 120-240 px with grainy tails) times an angular factor per frame (the
  dip, fully open and ~170 degrees wide in frames 0-5, closing to ~0.06 deep by frame 11, reopening, travelling ~20
  degrees a frame); the residual is the cells' sampling noise. The grain is white noise that clumps a little.
- **Built**: `ring.wgsl` (`make.py` writes both factors as tables) through `errorDiffuse` random: round 1 already 0.963.
  Then the screen inline: a white noise mixed with `clump` of its four neighbours', kept in 0..1 (compare.py's detail and
  palette steered it: 0.15 too clumpy, a zero-mean mix sprinkled specks on the empty paper, 0.045 best). Rounds
  0.963 -> 0.946 -> 0.971 -> 0.944 -> 0.965 -> 0.977.
- **Made**: `templates/speck-ring` (`recipes/dither-1bit/speck-ring.json` + `speck-ring/ring.wgsl`).
- **Gaps**: `wave-profile-fit` (1: measured here as tables; a parametric dip would make it remixable), `screen-clump`
  (1: `errorDiffuse` random has no correlation knob). The density tables are the gif's motion, recorded in `source`.

## arena-250298: fixed dots on one measured wave (now 82 -> 96)
- **Searches** (3 + list): `passes/stipple` (the verdict's route), `generators/dot`, `patterns/dots`, ring templates.
- **Measured** (`measure.py`, `dots2.py`, `wave.py`, `offframe.py`): the ink is the darker of two near-equal levels (my
  first pass took the commoner dark as paper); 1,136 dots that never move, read from a composite with every place at the
  phase where its dots are smallest (one frame had merged the dots where the wave starts); the radius as one curve of the
  wave's phase (the quantile of the pixels' nearest-centre distances at each annulus's ink share: exact through any
  overlap; 1.3 px small, 11 px flooded); the speed from the two fronts (growth 9.97, shrink 9.81 px a frame, straight
  within 0.13 frames; a fit by the curve's spread had found a flat optimum at 8.15); the centre 6 px above the middle;
  the gif's 9 grey levels = 8-sample coverage resolved in linear light (1/8 -> 98 ... 7/8 -> 227).
- **Built**: round 1 reused `passes/stipple` with the measured wave as a tone (gamma 0, grow 1000): 0.950, region 0.807.
  Then `dots.wgsl` (discs at the gif's centres, radius by phase, the standard 8x samples): 0.939 (the frame-2 centres:
  a white hole round one dot in the flooded middle) -> 0.968 (the composite's centres) -> 0.968 (mirrored edge dots as
  stand-ins: nothing) -> **0.982** (41 off-frame dots read from the border ink on the plateau; border coverage 0.53 ->
  0.87, as the gif). 94.5 % of pixels at exactly the gif's grey.
- **Made**: `templates/swelling-dots` (`recipes/dither-1bit/swelling-dots.json` + `swelling-dots/dots.wgsl`).
- **Gaps**: `stipple-positions` (2: the stipple pass cannot take a table of centres), `wave-profile-fit` (1),
  `two-speed-fronts` (1). The centres are borrowed geometry, recorded in `source`.

## The lane's lessons
- **What carried the batch**: reading each gif as its renderer's numbers before any look-alike, in small scripts in the
  piece folder, each checked by a count: cells that agree (the torus), a rank-one residual against the sampling noise
  (the ring), pixels at the exact grey (the dots). Three questions settled each one early: does the grain hold still
  (share of ink that stays ink), which level is the ink (by share, not by name), and what the gif's few greys are (the
  torus: an export tent's; the dots: 8 samples in linear light; the ring: none). The foundation got close on its own:
  `passes/stipple` 0.950, `errorDiffuse` random 0.963, `dither-ring` 0.865; the measured inline versions took them to
  0.936-0.982. `effect/pixel-upscale` (pixel-craft-1's) fitted the torus's edges exactly: a plugin from another lane
  carried part of this one.
- **What misled**: the verdicts' numbers for the foundation's knobs (dither-ring's "tune only the light and the phase":
  the screen's offset, the camera and the centre mattered more; the stipple's spacing 15 and size 20 against the gif's
  10.3 px neighbours and 11 px flood; `animate 1` for specks that hold still); the trace's ink and paper for the dots
  (the dark is the commoner); a speed fitted by a curve's spread (flat); stand-ins mirrored across the frame's edges
  (the gaps were where real dots outside are). compare.py's strokes delta on a dithered field (the torus: "0.66x thinner"
  at 97.5 % cell agreement) follows a few lit cells splitting solid ink; ignore it there.
- **Manual lines unclear or wrong** (for the integrator):
  - `errorDiffuse`'s bayer kernel has no offset, matrix or grid origin: a gif's ordered screen is often the same matrix
    shifted or on a grid not starting at 0 (note left in `library/notes/passes/errorDiffuse.md`).
  - `stipple` cannot take dot positions; a gif's dots are rarely a jittered grid (`stipple-positions`).
  - compare.py's palette is read on a downscaled frame, so it moves with the clumping of a 1 px grain, not only with the
    colours: worth a line (it steered the speck ring's grain with detail).
  - A line for animated 1-bit gifs: check the ink by share (two near-equal levels), whether the grain holds still, and
    read the gif's few greys as the renderer's anti-aliasing (k / 8 in linear light = 8 samples).
  - The lane file as read at 17:27 listed `wave2` but carried no "Shift 1" note, and its `start_from` lists were not
    re-cut (still dither-ring, dither-ring, none); the vibe row of `docs/engine-for-bots.md` had shift 1's lessons.
- **Not done**: no plugin (each process lived as inline WGSL in its piece; the reusable parts are notes and templates);
  no `library.mjs build` (the integrator rebuilds; `library.mjs check` ok, 265 entries; `recipes.mjs check` 78 ok);
  git untouched. Two JSON edits went through `node -e` (no PowerShell `Set-Content` anywhere).
