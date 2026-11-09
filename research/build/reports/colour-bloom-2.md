# colour bloom, shift 2 (colour-bloom-2, 2026-11-09)

Three references of family chroma-field, in the lane's order. Every piece runs and captures; every result file is in
`research/build/results/`. Nothing committed (git read-only).

| reference | predicted | by eye | compare overall / region | rounds | minutes (clock) | piece |
|---|---|---|---|---|---|---|
| arena-2122734 (a chemigram: black disc, violet run, brushed edge) | close, 72 | **76** | 0.967 / 0.910 | 5 | 20 (18:42:06–19:01:54) | `sketches/chroma-field/2122734-orb-run` |
| arena-47743789 (Creative Coding Day2: tapered sticks on grey) | close, 70 | **72** | 0.898 / 0.807 | 6 | 21 (19:02:41–19:24:05) | `sketches/chroma-field/47743789-stick-heap` |
| arena-47743793 (Creative Coding Day3: neon sticks on white) | close, 70 | **76** | 0.895 / 0.786 | 5 | 11 (19:18:30–19:29:26) | `sketches/chroma-field/47743793-stick-spill` |

Reference 3's box opened while reference 2's last fit was running (its fit ran on the CPU beside reference 2's), so the
two boxes overlap by six minutes; the shift took 48 minutes in all.

## arena-2122734: orb-bleed fitted, plus a fourth dye and the brushed edge (76 against 72)
- **Process.** orb-bleed's chemigram shader (dyes released from one capsule, each reaching as far as its wetness lets it;
  colour = the emulsion times exp(-sum of density x absorbance)), every number refitted to the print, plus two things
  the print does that the template did not. A **fast cyan front**: the blue's outer rim is cyan (optical density 1.77 / 1.17 /
  0.37) while the column is violet inside, so the blue's fastest component runs farthest; a fourth dye absorbing red
  only, stronger on the left. A **brushed emulsion**: the paper was coated with a wide flat brush in vertical strokes, each
  ending at its own height (below the end it is the border's white, blue 247, not the cream's 232); the pink stops at its
  own stroke ends a few px higher, pools just above them, keeps a pale share below in one stroke, and shows bristle
  streaks only in the last ~30 px; a row of bristle teeth on both edges; a faint paper fibre on the bare border.
- **Fitted, not tuned.** `measure/twin.py` is a numpy twin of the shader (the capsule distance, smoothsteps, Beer-Lambert,
  the noise at its mean) fitted with least squares in OKLab on a 2 px grid: mean ΔE 0.026 → 0.012 and region 0.726 →
  0.907 in one round. What it found were the template's three known misses: the black core does not run down as a
  column, it narrows in a V under the orb (half-width 42 px at y 215, 30 at y 250, gone by 290, plain in the blue channel
  alone); the indigo absorbs red and green alike (epsB ≈ 2.1, 2.3, 0.68, where the template's 3.6, 3.1, 1 sent the
  end to 4, 4, 68 against the print's 31, 13, 99); the run widens as it falls (r2 88 > r1 72).
- **Why 76:** the run, its colours and the brushed staircase are the print's; its stroke ends are painterly where ours
  are clean blocks with teeth, and the left cyan rim is a little narrower.
- **Made:** template `recipes/chroma-field/orb-run.json` with `orb-run/print.wgsl`, `twin.py` (fit, then write into
  piece.json), `edge.py` (the emulsion's edge per column) and `brush.py` (where the pink stops); note
  `library/notes/templates/orb-bleed.md`.
- **Gaps:** `brush-edge` (done as data inside the shader; a finishing step that brushes any layer's edge would let a
  document say it, 2), `stroke-paint` (the paint inside each stroke, 3), `dye-run-profile` (closed by the fit, 1).

## arena-47743789: segment-detect, a capsule fitter (72 against 70)
- **Process.** The thumbnail is a p5 sketch: circles swept along segments with radius and colour lerped end to end in
  sRGB (red to cyan passes through grey). Each stick is therefore exactly the shape system's uneven capsule with a linear
  gradient in `space: "srgb"`, laid on with `gamma: "srgb"` as a 2D canvas does, in drawing order; letterbox bars and a
  white title (Century Gothic stands in for its geometric face).
- **The tool (the verdict's gap `segment-detect`, 8 points).** `stick-heap/capsules.py` fits the list of sticks to any
  picture of straight tapered two-colour strokes: greedy analysis by synthesis on a half-size twin (each stick thrown
  where the residual is large, hill-climbed, its end colours solved in closed form), the order repaired pair by pair
  (which stick's gradient shows in each overlap), every stick refitted against the stack above and below it, and
  `--init` to prune, extend and refit. `build.py` writes the document. 51 sticks, rms 0.074; no stick placed by hand.
- **Why 72:** almost every stick is in its place with its taper and colours; a pale stick under "2020: Day2" (the area
  under the letters is unscored), the blue teardrop read as a blob with a pale tail, a missing thin violet stick and a
  few wrong pieces in the crowded lower left differ. The Day2 title probably has the same soft shadow as Day3's (its
  ground is mostly covered by sticks, so I could not measure it); the builder's `--shadow` was made after this box closed.
- **Made:** template `recipes/chroma-field/stick-heap.json` with `capsules.py`, `build.py`, `title.py`, `shadow.py`.
- **Gaps:** `segment-detect` (closed; its misses, 4), `typeface-missing` (2).

## arena-47743793: the template on Day3, and a title's shadow (76 against 70)
- **Process.** stick-heap as it is, its fitter run on the Day3 thumbnail (0.876 on the first run, 0.890 after one
  `--init` pass). The one difference between the two thumbnails: the white title on white is readable only through a
  soft grey shadow (measured on bare ground: 225 on 255 at 2–3 px from the letters, 250 by 5–6 px), which the fitter had
  been explaining with pale sticks. Now drawn: a #999999 copy of the title in its own layer, blurred (radius 1.2) and
  multiplied under the white title by a `finish` system; the shadow masked out of the fit (`--mask-shadow`) and pale
  sticks in the title box dropped (`--drop-grey`, `--pale`).
- **Why 76:** stick by stick the thumbnail's (sharp tips, round heads, hue shifts), the title reads as in the original;
  a few sticks in the crowded middle and pale leftovers under "2020: Day3" differ.
- **Made:** no template (the same look as stick-heap; one per look); its tools grew (`shadow.py`, `--mask-shadow`,
  `--shadow`, `--drop-grey`, `--pale`) and its note says how.

## The lane's lessons
- **What carried the shift: fit the renderer's own model to the reference.** Both verdicts' blockers were authoring
  time ("the known misses" of a hand shader; "every capsule measured by eye"), and both went the same way: write the
  renderer's model as a numpy twin and let least squares or analysis by synthesis place it. The orb's 25 numbers in four
  minutes; 51 sticks in five. This continues shift 1's scan-clip/fit.py: the lane now has three fitters (feathered
  ellipses, a chemigram shader, tapered capsules).
- **Greedy shape fits:** with plain squared error the first shapes are fat averaging blobs (radius 40) that grey the
  picture; cap the size, truncate the loss (quadratic up to 0.2 in sRGB, flat beyond), solve each shape's colours by
  reweighted least squares so crossing shapes stop pulling them, and stop on a share of the residual low enough for the
  truncated gains (0.02 %). Refitting each shape against the stack above and below it was worth as much as the greedy
  pass itself (rms 0.112 → 0.074).
- **Read one channel at a time.** The blue channel alone showed the orb's core narrowing in a V (luma hides it under the
  deep blue) and found the emulsion's own edge (its step to the border's white).
- **What the fitter explains with shapes is a clue.** Pale sticks under a white title were its shadow; a free fit on a
  2 px grid softened a crisp disc (hold the edge param); my first edge measure read a pale cream strip as border.
- **Misled, with notes left:** orb-bleed's "lower kMax to about 6" (the fit says 68 with kIn 0.42: the core narrows in a
  V); the indigo's absorbance; the brushed edge (all in `library/notes/templates/orb-bleed.md`).
- **Misled, no note (the comparer is not mine; for the integrator):**
  - compare's "soften: post.blur ~0.5" hint on both thumbnails: any blur (0.5, 0.27, 0.15) lowered scale and region more
    than it raised edges (0.898 → 0.886 at 0.15); the thumbnails' 1.5 px edges are their scaling. The hint could look at
    scale before suggesting a blur.
  - compare's grain metric reads the flattest 40 %, which on a print with a white border is the border: matching the
    border's measured fibre (sd 1.64) pushed grain to 0.82 and detail to 0.85; a faint fibre keeps both above 0.93.
  - compare's palette metric stayed at 0.76–0.77 for every Day3 round while region and colour moved (the k-means count
    again, as in shift 1); its colour count flips 9 / 10 on the chemigram with no visible change.
- **Manual lines to fix:** "By vibe: colour bloom" could add `orb-run` (0.967, 76: fit the shader with its twin) and
  `stick-heap` (0.898, 72: `capsules.py` for any picture of straight tapered strokes); the Shapes section could say a
  p5 `lerpColor` gradient is `space: "srgb"` (the verdicts said OKLab); orb-bleed's recipe note still lists "lower kMax
  to about 6" as the fix for its neck.

## Rule slips and safety
- One shell-guard refusal, not retried: a command whose quoted grep pattern read as a path (`C:/note`); its copy step
  (the builder's last option into the template folder) was done with Read and Edit instead, and the line it searched for
  with the Grep tool. One mistake of my own, caught at once: `python -I` hid the user site-packages (numpy), so the first
  fit did not start; run without `-I` (the image is the collection's own file, not a download).
- GPU: only `capture.mjs` and `compare.py`, one at a time through the lock (two waits, behind another bot's captures);
  17 captures, no gate run, no budget error, no stopped capture; the heaviest frame 0.045 ms of GPU (Day3 with the
  shadow layer). The fits ran on the CPU (numpy and scipy), two at a time at most.
- Writes: my three piece folders, `recipes/chroma-field/orb-run*` and `stick-heap*`, `library/notes/templates/orb-bleed.md`,
  three result files and this report. Nothing in `collection/` (no `analyze.py` run; the embeds have no trace and the
  still's trace was not needed). The hook's suggestion to start a preview server was not followed (the brief forbids the
  preview tool and browsers).

## Final summary
- arena-2122734: 76 by eye (predicted 72), 0.967.
- arena-47743789: 72 (predicted 70), 0.898.
- arena-47743793: 76 (predicted 70), 0.895.
- Library: templates `orb-run` (with its shader twin and brush-edge measures) and `stick-heap` (with `capsules.py`, the
  segment-detect fitter); a note on orb-bleed.
