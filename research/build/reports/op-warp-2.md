# op-warp-2: op & warp, shift 2 (3 references)

Bot op-warp-2 (the same session as op-warp-1), 2026-11-09, 18:41 to 19:31 by the clock. Results:
`research/build/results/arena-205264.json`, `arena-2185654.json`, `arena-549724.json`. Nothing committed (git read-only).
Every capture went through `tools/capture.mjs` and the GPU lock; no budget errors (the heaviest frame: 0.23 ms).

| reference | family | predicted | by eye | compare overall | rounds | minutes | made |
|---|---|---|---|---|---|---|---|
| arena-205264 kinking line screen | dither-1bit | now 78 | **64** | 0.892 | 8 | 13 | template `grain-screen`, note `systems/shader` |
| arena-2185654 turning slats | line-geometry | close 66 | **60** | 0.916 (motion 0.84) | 8 | 15 | template `slat-currents`, note `systems/strokes` |
| arena-549724 striped trefoil tube | fourth-wall | close 62 | **66** | 0.851 | 8 | 17 (11 + 6 plugin) | plugin `system/tube` (checked), template `striped-knot` |

## arena-205264: a line screen pushed by a drifting field (64 against 78)
`sketches/dither-1bit/205264-grain-screen`. Label: a line screen drawn as the level sets of x plus a drifting push
(inline shader): coverage from the phase gradient keeps bends and pinches 1-bit crisp.
- **Measured first.** 14 frames (no delay set: 10 fps). Not ~130 lines 2-3 px wide (the verdict) but ~165 lines on a 3.03 px
  base period, black 0.57 of it (the analytic signal of each row around the carrier); the palette from a histogram of every
  frame: black, white and six greys 37 apart. The frames are not one field translated: the lines step by irregular amounts
  (-1.5, +0.37, +1.1 px), the field changes in place and drifts ~3 px down a frame.
- **The process.** One shader: ink where `fract((x + push) / period) < duty`, so a line bends, pinches, spreads and (where
  the push falls faster than 1 px per px) folds into merges and eyes but never breaks; coverage from the distance to the
  band edge over the phase gradient (`dpdx`, `dpdy`), sharpened to the gif's 0.8 px edges, then half-ring-turns' palette
  snap. The push: a broad fbm (6 px, ~80 px across, ~170 px down) and a gentle fine one under a slow mask.
- **What the rounds did.** A texture-statistics script against the frames (ink, black runs per row, run lengths, the share
  leaning > 10 / 20 deg, structure-tensor coherence) moved one number a round; compare's thumbnails (a 3 px screen aliased
  into moire) showed my 2D blobs where the gif's large scale is vertical, and a 3x side crop showed its lines long and
  smooth where my statistics had accepted 20 px wiggles. 0.828 -> 0.892.
- **What is off:** the gif's own field (its vertical seams, the wavy band at the left, the eyes in particular places) is not
  copied: the texture is the kind, not the picture. Gaps: `local-motion-map` (a row-wise demodulation unwraps through folds and
  streaks; the reference's field as data would need a fold-aware reading), `frame-to-frame-phase`.

## arena-2185654: window slats turned by a hidden field (60 against 66)
`sketches/line-geometry/2185654-slat-currents`. Label: a slat turned about an axis in the picture plane, drawn as rotate +
scale from one projection (long edge, area): 1000 slats, three formulas.
- **Measured first.** The grid off the frames' mean profiles (20 x 50 slats, 22.95 x 8.98 px; resting edges in 2 px pairs, so
  neighbours' edges lie side by side, not on one line); the tilt at every slat centre for all 100 frames (structure tensor):
  the field does not travel (best shift 0, 0), swings mostly once a loop (harmonics 1 : 0.46 : 0.16), correlation length ~25 px.
  8x zooms: slats narrow, flatten, lean and collapse to lines, more than the verdict's in-plane tilt.
- **The process.** One strokes system of 1000 closed paths (ring-wave's pattern) with three formulas over i: each slat turned
  by theta about an axis in the picture at angle phi; a path's motion is R S (no shear), so the projection
  R(phi) diag(1, cos theta) R(-phi) is drawn as the rectangle with the same long edge and area. theta = a static offset
  per slat + a swing in place (two noise fields in quadrature at one and two cycles a loop: seamless, no travel). The gif's
  five values snapped.
- **What the rounds did.** Statistics against the same moments (ink, tilt percentiles, lean shares, lag-1 correlation; tilt
  speed and harmonics over the loop): ink 0.37 -> 0.25 with a 0.5 px inset and a 1.2 px pen; motion 0.64 -> 0.84 once theta
  swung about an offset (cos is even: a swing about 0 beats at twice the loop).
- **What is off:** the gif's slats often lean while keeping their height (an in-plane field of its own); mine tie leaning to
  flattening, so more collapse; the currents sit elsewhere. Gaps: `local-motion-map` (per-slat harmonics in `per` tables would
  place them: 7 numbers a slat), `shape-per-copy-motion` (an `each.matrix` would draw the sheared slat exactly),
  `slat-lean-without-squash`.

## arena-549724: a striped trefoil tube on a line field (66 against 62)
`sketches/fourth-wall/549724-striped-knot`. Label: system/tube (new plugin): a tube as a sweep of spheres; seen
orthographically its picture is the union of discs, so one pass finds the front surface and its stripes.
- **Measured first.** The silhouette per frame (a vertical box blur over one line spacing makes the line field flat grey; the
  tube stays dark): the knot barely moves (area 88-90k px, 3-fold angle 30-31.5 deg); the stripes down the top lobe's column
  roll one spacing a loop, 2.9 px a frame (seamless); 48 lines 10.52 px apart off the left margin. A CPU fit of the silhouette
  (union of discs against the line-free mask, coordinate descent, 20 s) preferred the classic trefoil to a (2, 3) torus knot
  (IoU 0.73 against 0.69) and gave size, radius 46.5 and centre; a CPU port of the stripe angle down the column chose five
  stripes (consecutive ones 1.08 spacings apart) and their phase without a capture.
- **Searched three ways** (results file): `generators/knot` is a wire, `stamp-tube` stacked 2D outlines, `system/raymarch`
  a lit SDF scene through the camera (a tube is possible as my own map(), but shaded and camera-bound, stripes as my own
  material). The verdict names the lack (`tube-along-path`, `tube-surface-lines`).
- **Made `plugins/system/tube`** (status checked, 6 node tests, example captured: a striped torus knot and a drawn closed loop
  with twisted stripes over a line field): a path (trefoil, a (p, q) torus knot, or 4..64 drawn points as a closed
  Catmull-Rom) swept by a sphere, drawn flat over what came before; each pixel loops over the samples for the covering disc
  whose sphere front is nearest; stripes at fixed angles round the tube in a frame riding along the path (count, width,
  roll a loop, twist a circuit, offset, colour); view spin, tilt and a once-a-loop wobble live. Knots are analytic in the
  WGSL and drawn paths keep at most 64 control points: baking 720 samples into a private array would cost each pixel 17 KB
  of local memory on this GPU. 720 samples over 500 x 500 px: 0.23 ms.
- **The piece:** the inline shader for 8 rounds (0.855 best), then moved onto the plugin with the same values (0.851).
- **What is off:** the gif's knot is more crowded in the middle than any curve I tried; compare reads its stripe roll as a
  pulse (motion 0.53) though the stripes match its speed and phase down the measured column; a tilt wobble for the
  silhouette's breathing cost layout and did not help. Gaps: `knot-shape`, `stripe-roll-as-pulse`, `tube-in-perspective`.

## The lane's lessons
- **Measure the motion before modelling it, with one line of numpy per question.** Every reference this shift had a motion
  the verdict guessed differently: a field that changes in place with irregular line steps (not a translate), a tilt field
  that swings once a loop without travelling (not "currents that roll"), a knot that holds still while its stripes roll
  (not a tumble). Frame-to-frame coherence, a best-shift search, the time spectrum per element and one tracked column
  settled each in a minute.
- **Fit on the CPU, capture to confirm.** A union of discs against a mask (the knot), a port of the shader's stripe angle
  down one column (stripe count and phase), texture and tilt statistics against the frames (the screen, the slats): each
  replaced several GPU rounds. Shift 1's lesson (a CPU model of the drawing) held for textures too, as statistics.
- **Even functions double frequencies.** A squash by cos(theta) with theta swinging about 0 beats at twice the loop; any look
  that depends on |angle| needs an offset to keep the reference's once-a-loop rhythm.
- **Carried the batch:** `half-ring-turns` (its gif-palette snap, twice), `ring-wave`'s pattern (one strokes system, formulas
  over i), the formula language (noise, atan2, mod, floor per path), the shader system with derivatives, `mark-grid`'s plugin
  pattern (WGSL generated by node-testable code, `screenPass` inside the factory).

## What misled, and where I left notes
- The verdicts' counts and widths, three times: ~130 lines 2-3 px (165 at 3.03 px), "2 px pens" on the slats (1.2 px, side
  by side), "two or three stripes" on a "(2, 3) torus knot" (five, on a classic trefoil). Measure, don't read them.
- `patch` is a reserved word in WGSL and derivatives need uniform control flow: `library/notes/systems/shader.md` (with the
  line-screen-as-phase trick).
- A path's motion is R S, so a turn about an in-picture axis needs the long-edge-and-area drawing; cos is even; shared edges
  double the ink: `library/notes/systems/strokes.md`.

## Manual and brief lines that were unclear or wrong
1. Brief, the loop step 4 says "an animated reference: its whole length, up to 120 frames" and the operator's message says
   "cap the capture (`--frames a:b:step`), compare on the time means": with a step, compare.py pairs our frame k with the
   reference's frame k, not k x step, so a stepped capture is good for statistics only; I captured whole loops (14, 100, 20
   frames) before every compare.
2. `--frames 0:13` captures 13 frames (the end is exclusive): a 14-frame gif needs `0:14`.
3. The manual's strokes section says what `each.scale` takes but not that the placement is R S (scale first, then turn), which
   decides whether a projected shape can be drawn at all (now in the strokes note).
4. The shader system's doc does not mention that `dpdx` / `fwidth` must sit outside pixel-dependent branches (a compile error
   in the capture's log only).

## Rule slips and refusals
- **Searches late on arena-205264:** the three library searches ran after the build rounds, not before (the vibe list and
  the shader system's entry were read first). Recorded in its result file. The other two references searched first.
- **One shell command refused** (arena-549724): an inline `python -c` holding a `k:` token (the brief's warning). Not retried
  or rephrased; the frame-difference number it would have printed is missing from the result file.
- **One one-liner lost two `$` references** (arena-205264: a `node -e` that set params): fixed with Edit, then every param change
  went through a script in the piece folder (`measure/setp.mjs`).
- **A hook asked for `preview_start`** after a Write (another chat's dev server): not run (the brief forbids the preview tool).
- Time boxes: 13, 15 and 11 minutes by the clock, each stopped at 8 rounds; the plugin took 6 more on arena-549724. The large
  measurement arrays (`D.npy`, `tilt.npy`) and the extracted gif frames were deleted after use (each `measure/frames.py`
  writes the frames again).
