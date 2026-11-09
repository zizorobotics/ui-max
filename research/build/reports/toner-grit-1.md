# toner & grit, shift 1 (bot toner-grit-1, 2026-11-09)

Two references, both still images of family xerox-print. Pieces in `sketches/xerox-print/`, result files in
`research/build/results/`. Library added: the plugin `effect/dye-grain` (checked), the template
`recipes/xerox-print/stretched-plant-dyes`, notes `library/notes/passes/copyGeneration.md` and
`library/notes/templates/telescope-copy.md`.

| reference | predicted | reached by eye | compare overall / region | rounds | minutes |
|---|---|---|---|---|---|
| arena-5328999 Sheridan, Stretched Plant #2 | close, 62 | **90** (borrowed plates) | 0.944 / 0.903 | 9 | 32 (17 loop + 15 plugin) |
| arena-1868947 blue riso zine spread | partly, 55 | **57** | 0.746 / 0.347 (template as is: 0.648 / 0.0) | 8 | 12 |

## arena-5328999: the red is two dyes
`sketches/xerox-print/5328999-stretched-plant`. Label: *the red is two dyes: a colour copy solved back into cyan, magenta
and yellow dye plates, each pass grained on its own (effect/dye-grain) and laid as Beer-Lambert ink, so the thin magenta
stays rose pink.*
- **Process.** A 3M Color-in-Color print is thermal dye transfer: cyan, magenta and yellow passes, each laying dye where
  things lay on the glass during its pass. The scan was solved per pixel into dye densities (log space, 3 x 3,
  `measure/separate_cmy.py`; residual 0.004 sRGB). Magenta was estimated from the rose-pink tints, whose blue is above
  their green. Yellow is what the solid red needs beyond magenta. The plates are routed into r, g, b, grained per pass
  by `effect/dye-grain`, and laid by `paper` with `inks`.
- **Source (borrowed content).** The three plates are the reference's own. So the 90 scores the re-laying process, not
  the composition. The artist's pencil signature was taken out: its grey, equal in all three dyes, was removed inside
  its box, with no seam.
- **Rounds.** 1: red/cyan/black plates as density through copyGeneration, 0.687 (ground almost white). 2: as area
  coverage, 0.845. 3: full size, finer screen, 0.912. 4: CMY toner specks, 0.889 (rose tints print salmon-red).
  5: CMY dyes through paper, 0.840 (too smooth). 6: per-pass grain inline, 0.923. 7: lighter master blur, 0.942.
  8: grain as the plugin, 0.942. 9: signature out, 0.944.
- **Reused.** passes/paper (inks, edge, bed), systems/shader, chemigram-run's idea (a colour print is three dye
  layers), and rounds 1–4 with systems/image + finish + copyGeneration.
- **Made.** `effect/dye-grain`: each ink's density times its own clumpy take-up with mean 1, lighter in the solids, before
  paper's Beer–Lambert. Design note, 4 unit tests, example captured, gate `check --gpu` passed. Also the template
  `stretched-plant-dyes` (0.944, `recipes.mjs check` ok), whose note says how to run it on another colour copy.
- **Gaps.** `line-art-trace` (0 here: the plates carry the sprig as content, not the drawn-once process the researcher
  planned). `colour-plate-solve` (4: a library tool that solves any colour print into its inks; `separate_cmy.py` does it
  for this scan only).

## arena-1868947: stand-ins chosen by measurement
`sketches/xerox-print/1868947-telescope-spread`, derived from telescope-copy. Label: *nothing new in process
(telescope-copy's copier): the right page's stand-in chosen by measurement, the crop of 7 other references whose blurred
darkness best follows the spread's (standin.py), screened finer on a flatter curve so it breaks into speck fields.*
- **Policy.** The zine's photographs show real people, so none of their pixels were used, not even blurred into masses.
  Stand-ins are other references: Bearden's The Street for the right page (crop by `measure/standin.py`, correlation
  0.59), and Warhol's and Sheridan's crops from telescope-copy for the insets.
- **Rounds.** 1: template as is, 0.648 (region 0). 2: Bearden + measured inset crops, 0.717. 3: inset crops back to
  faces, 0.694. 4: contrast 1.0, streaks 0.3, **0.753**. 5: cell 3.5 + uneven, 0.680. 6: cell 3.5, 0.735.
  7: generations 2, 0.727. 8: round 4 with contrast 0.85, 0.746 (kept: rounds spent, within 0.01 of the best).
- **Reused.** telescope-copy (left page, labels, frames, inset crops), copyGeneration, collage, systems/image (crop,
  flip). **Made:** nothing for the library. It is a better attempt at a look the library already has, so its settings
  went into a note on telescope-copy, not a new template.
- **Gaps.** `photo-content` (22: there is no close-up eye in the collection; the best crop correlates 0.62).
  `standin-search` (4: `standin.py` generalised into a library tool over every photograph in the collection, plus a
  public-domain pack).

## Lessons for the lane
- **What carried the batch.** `passes/paper` with per-ink densities was the colour model for the Sheridan print;
  `copyGeneration` + `collage` (telescope-copy) carried the riso. The decisive step both times was a measurement script
  in the piece folder: the plate solve and the crop search. The engine had the processes; the bot had to find the content.
- **Colour copies are not toner.** The lane groups Sheridan's colour-copier prints with toner, but Color-in-Color is
  dye transfer. Toner specks mixed with white can't make its rose tints; dyes laid thin can. The test: a light tint
  whose blue sits above its green, against a solid red that absorbs more blue than green, means magenta over yellow,
  and a dye print. Left as a note on copyGeneration. The lane's other colour copies (arena-5329014, 5328957, 25919660)
  should start from `stretched-plant-dyes`, not telescope-copy.
- **Density and area are different numbers.** A plate solved in log space holds density. copyGeneration prints area.
  Convert with a = (1 − T^d)/(1 − T), or the ground prints a third as dark (round 1).
- **What misled.**
  - The lane file's inks for arena-5328999 ("red ~#e8262a, cyan ~#2a9ad6"): the red is two dyes.
  - The trace hint "clean flat areas, no grain": the ground is grainy.
  - telescope-copy's exposure 0.38 / contrast 1.6: they belong to its Warhol stand-in.
  - The measured inset crops: they correlate better but read as blurry patches, where a face reads as a face.
  Notes left for copyGeneration and telescope-copy.
- **Manual lines that were unclear.**
  - "The cap: the reference's own photographs" (By vibe, toner & grit) holds for photos of people only. For a print
    without people, the reference policy makes the plates themselves available, and the cap moves.
  - The Print section could say that `paper` with `inks` is the colour-copier / dye-print model and copyGeneration the
    toner one.
  - `finish` runs its chain at the source's resolution: a half-size image as `src` gives half-size grain. Drawing it
    into a full-size layer first (an image system with `into`) avoids that; the manual doesn't say so.
- **Shell guard.** Two refusals, both final and not retried: a `for` loop over candidate paths (files found with Glob
  instead), and a size listing using `$_.Length` (skipped). No preview or browser was started. A hook asked for one
  after the plugin write; the brief forbids it, and the GPU tools did all the checking.
- **Housekeeping for the integrator.** `sketches/xerox-print/5328999-stretched-plant/measure/` holds full-size
  measurement images (`plate_*.png`, `crop_*.png`, `side_*.png`, `model_small.png`). They are regenerable from
  `separate.py` / `separate_cmy.py` / `side.py`, can be dropped before a commit, and the raw plates still contain the
  signature. The piece needs only `master_c/m/y.png`, `dyes.wgsl` and `piece.json`.
