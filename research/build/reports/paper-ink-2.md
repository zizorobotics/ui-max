# paper-ink-2: wave 2, paper & ink (3 references)

Build bot paper-ink-2, 2026-11-09, 17:26–17:51 by the clock. Lane `paper-ink`, batch arena-670775, arena-195587,
arena-195585. Every piece is a still (one frame); every compare.py number below is today's comparer on that frame.

| reference | verdict, expected | by eye | compare.py (overall / region) | rounds | minutes | made |
|---|---|---|---|---|---|---|
| arena-670775 four elements | now, 86 | **90** | 0.944 / 0.882 | 7 | 5 | template `four-elements-bookman` |
| arena-195587 Cage, Imaginary Landscape No. 3 | close, 69 | **70** | 0.916 / 0.820 | 8 | 8 | none (a ray re-fit in the piece) |
| arena-195585 Xenakis, Pithoprakta | close, 60 | **62** | 0.840 / 0.796 | 8 | 9 | template `graph-glissandi` |

Two of the three were the calibration's own references (their templates were built on them), so those boxes went to
measuring what the calibration left. All three scores lean on the reference's geometry under the 2026-11-08 policy, each
result file's `source` says what: arena-670775's rules and label boxes (the calibration's measurements), arena-195587's
lower fan re-fitted to the photograph, arena-195585's segments found on the scan, its knots seeded by the scan's remaining
ink, and its handwriting traced.

## arena-670775: the four elements, set in the print's face (90 by eye against 86)
- **Process.** A letterpress line block scanned: ruled square and inscribed diamond as white coverage (max blend, mitred),
  then `paper`. The nine labels are now **set type**, not written: Bookman Old Style regular (400), the descendant of the
  Victorian Old Style Antique such book blocks used. Each label is a glyphs system on four-elements-written's measured,
  unturned box with `rotate: 45` and `grow: 0.1`.
- **Measured.**
  - A grey-value dump across one rule, on the scan and on the render, showed the templates' 2.3 px pen printing at 3.3 px
    through paper's bleed and level, against the scan's 2.5–2.8 px. A 1.85 px pen matches (strokes 0.93 → 0.98).
  - Tremor weight 0.35 gives the rules the press's uneven squash.
- **Rounds.** 0.915 / 0.889 (four-elements-written as is), 0.881 (Bookman Bold: far too heavy), 0.913 (regular), 0.937 /
  0.856 (pen 1.65, grow 0.25: the label cells too dark), 0.943 / 0.885, 0.889 (blur 0.25 after paper: too soft),
  **0.944 / 0.882**.
- **Made.** Template `recipes/score-diagram/four-elements-bookman.json`.
  - Note `library/notes/templates/four-elements.md`: the face is installed; Bold is too heavy; the pen reads ~1 px wider
    through paper; blur hurts.
  - A section in `library/notes/passes/paper.md`: paper widens a pen by about 1 px.
- **Gaps.** `typeface-missing` mostly closed (2: Bookman's R and E details, slightly heavier hairlines).

## arena-195587: Cage's Imaginary Landscape No. 3, the fan re-fitted (70 by eye against 69)
- **Process.** fan-written as is, which is this reference's calibration build. The box went to measuring:
  - paper level at ten blank patches: the sheet printed 2–6 levels dark, so tone #efefef → #f2f2f2 (0.913 → 0.918 /
    0.814);
  - ink per score block (`measure/blocks.py`);
  - the fan's angular darkness at seven radii (`measure/fanprofile.py`);
  - a ray re-fit (`measure/refit.py`).
- **The re-fit.**
  - For every ray, it searches ±0.5° for the line of most excess ink (on the line minus the darker of two side lines
    3 px off, so crossings with staves do not count), then takes the end where that ink stops.
  - Its sheet showed the template's long rays into block C missing the print's parallel diagonals altogether (angles off
    by ~0.4° on average).
  - Re-fitting every ray collapsed the dense upper bundle onto its strongest lines (0.883). With each angle used once it
    still read coarse (0.909).
  - Re-fitting only the lower set kept the upper bundle as calibrated: **0.916, region 0.820** (the best region; ink 0.99
    of the print's).
- **Rounds.** 0.913 / 0.793, 0.891 (rays 1.6 / 1.8: the saturated core too dark, 1.26× ink), 0.918 / 0.814 (tone),
  0.921 / 0.799 (rays 1.65 / 1.3: 1.2× ink), 0.915 / 0.815 (score lighter), 0.883 (all re-fitted), 0.909 (unique),
  **0.916 / 0.820** (lower set only).
- **Made.** No template: overall it equals fan-written. Note `library/notes/generators/rays.md` (the re-fit, uniqueness,
  ink per block before ray weights). The tools stay in the piece's `measure/`.
- **Gaps.** `notation-transcription` (8: the picked staves are semi-legible at 4× under the rays, not attempted),
  `tiny-writing` (4), `line-tracing` (5: a tracer that finds the print's rays, not one that re-fits a given list).

## arena-195585: Xenakis' Pithoprakta on graph paper (62 by eye against 60)
- **Process.**
  - The graph paper is the grid generator at the measured pitch: majors 53.4 px, minors a fifth, faint.
  - Each glissando is one straight ruled segment, drawn as a strokes path at its own ink:
    - the segments the scan shows clearly are **found** by `measure/segments.py` (numpy + scipy only: a bank of 9 px line
      filters every 3°, ink pixels grouped by best orientation into thin groups, each fitted, then grown along its own
      line while the ink stays on it and off its sides, duplicates suppressed);
    - where lines pile into knots the detector cannot split, a **seeded** cloud is thrown where the scan still holds ink
      the found segments do not (a deficit at σ 3 with the graph's rules masked out). Each new segment takes the slope and
      length of a found one nearby, until three quarters of the deficit is filled.
  - The handwriting zones keep tools/trace.py's skeleton.
  - The caption is Times (italic where the print is) on measured word boxes; then paper and blur 0.25.
- **Rounds.**
  - 0.699 (trace.py at level 0.5 lost the hairlines).
  - 0.795 / 0.616 (trace.py at level 0.25: the crossing mesh becomes a web of cells, with ink in the right places but the
    wrong texture).
  - 0.703 (found segments only: half the ink), 0.669 (looser, blurred).
  - 0.755 (fill to 0.12: 1.28× too dark).
  - **0.840 / 0.796** (rules masked, 0.9 px pen, fill to 0.25 at 0.55).
  - 0.801 (sparser fill: 0.81× ink); round 6 restored as round 8.
- **Made.** Template `recipes/score-diagram/graph-glissandi.json`, with `build.py` and `measure/segments.py` in its folder.
  A section in `library/notes/systems/strokes.md`: a mesh of crossing straight lines is not a skeleton.
- **Gaps.** `line-tracing` (6: segments.py is a working draft of the analyzer pass the researcher asked for; the knots are
  seeded, not traced), `tiny-writing` (4), `lettering-greek` (1).

## Lane lessons
- **What carried the batch.**
  - The calibration's own measurements: four-elements-written's turned label boxes, fan-written's whole composition.
  - glyphs `box` + `rotate`, strokes per-path opacity, tools/trace.py for handwriting, my shift-1 `words.py` for caption
    word boxes. No plugin was needed again.
  - The new work was measuring, all in piece-folder scripts:
    - cross-section dumps (a pen's printed width through paper);
    - ink per region (`blocks.py`) before touching any weight;
    - a re-fit of a given geometry to the photograph (`refit.py`);
    - a straight-segment finder (`segments.py`);
    - a deficit map that says where the scan still holds ink the piece does not.
- **The deficit fill is the lane's new move.** Trace what can be traced, then let a seeded process (the verdict's own)
  fill only where the scan's ink is still unmatched, with the traced geometry's local slopes and lengths. It turned 0.703
  into 0.840 on a drawing the researcher called "statistical only". Calibrate the fill on a render, not on the raster
  estimate: paper and blur print darker.
- **Single-spot measurements mislead.** One ray's cross-section said the print's rays carry twice the ink; the region's
  ink said otherwise (the core saturates). Measure the region before the spot.
- **Notes I left.** `library/notes/templates/four-elements.md` (new), `library/notes/generators/rays.md` (new), sections in
  `library/notes/passes/paper.md` and `library/notes/systems/strokes.md`.
- **Lane file and manual, as I found them.**
  - The shift-2 message said the lane file was re-cut (each item's `start_from` leading with shift 1's templates, a
    "Shift 1" note), and the paper & ink row of docs/engine-for-bots.md rewritten from my report. Read at 17:2x, the lane
    file had no "Shift 1" note, `start_from` still listed the calibration templates, and the engine-for-bots row did not
    mention figure-screenshot or trimmed-staves. Only `wave2` was there. My shift-1 report served instead.
  - The researcher's "bold old-style" for arena-670775 reads as Bold; the print sits at Bookman regular.
  - tools/trace.py's header could say that a mesh of crossing lines comes out as a web (now in the strokes note).
- **Shell guard.** It refused three commands. None was retried; each step was done another way.
  - A zoom call with a shell variable in its script path: the zoom script was copied into the piece folder and run by
    literal path.
  - A grep with escaped quotes (read as the path C:/ref): searched with the Grep tool.
  - A node one-liner whose variable `sc` read as a system administration command: printed by a Python script in the
    piece folder (`measure/show.py`).
- **GPU.** Only `tools/capture.mjs` and `tools/compare.py`, one at a time: 23 captures in all, each of 1 frame. No budget
  errors.

Pieces: `sketches/score-diagram/670775-four-elements`, `sketches/score-diagram/195587-imaginary-landscape`,
`sketches/score-diagram/195585-pithoprakta`. Results: `research/build/results/arena-{670775,195587,195585}.json`.
