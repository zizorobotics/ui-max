# scan & relief, shift 2 (scan-relief-2), 2026-11-09

Batch: arena-1240485, arena-2601514, arena-25926722 (lane file `research/build/lanes/scan-relief.json`, `wave2`).
Results: `research/build/results/arena-1240485.json`, `arena-2601514.json`, `arena-25926722.json`. Nothing committed
(git read-only). Minutes are the clock's (`date` at each start and at each result file).

| reference | verdict, expected | by eye | compare (overall / region) | rounds | minutes | made |
|---|---|---|---|---|---|---|
| arena-1240485 Agnes Martin, two black squares | now, 83 | **82** | 0.939 / 0.872 | 7 | 16 | template `graded-wash` |
| arena-2601514 Phobos net poster | close, 63 | **61** (borrowed geometry) | 0.889 / 0.772 | 8 (+1 restore) | 20 | template `crater-net` |
| arena-25926722 Munari, xerografia originale | partly, 45 | **36** (stand-in city) | 0.806 / 0.553 | 8 | 12 | plugin `effect/scan-sweep`, template `slid-copy` |

## arena-1240485: Agnes Martin, a cream band, an ultramarine stripe, two black squares
- Piece `sketches/xerox-print/1240485-two-squares` (document, from my `banded-wash`). Label: *a wash whose thickness is
  measured: a warm grey dye's density fitted on the photograph's log colour, over an even blue wash, under opaque paint*.
- Process: measured first (the shift-1 lesson). The field darkens 0.6x toward the top right while the cream band above it
  is flat across, so the grading is the paint, not a lamp: banded-wash's light falloff was dropped. Two Beer-Lambert
  washes through `paper` on a tone of 1: r an even blue wash, g a warm grey wash whose density D(x, y) is fitted on the
  reference's smoothed log colour (`measure/fit.py`: a cubic in u, v plus a pooled line under the stripe, a thin rim at
  the left edge, the bottom edge, a corner where the brush ran out; the inks are exp(alpha) and exp(beta) of the fit),
  b the cream band with its last 5 px fading above the stripe. The brush: horizontal strokes, pools, fine mottle and a
  few vertical drags (only the noise's peaks, a signed power: a plain noise made a corrugation), drag mean 6 px. The
  stripe and squares are opaque paint on sub-pixel edges; the frame's dark gap is one keystoned quad ring measured from
  each edge row's coverage (1.9 px wide); display soften and `effect/scan-grain`.
- Rounds: 0.894 / 0.858 (frame line half a pixel high: my edge script reported pixel indices) -> 0.919 -> 0.938 / 0.876
  -> 0.936 (plain drags: a corrugation) -> 0.932 (peaked drags too strong) -> 0.936 -> 0.939 / 0.872.
- Made: `recipes/xerox-print/graded-wash` (+ wash.wgsl, soften.wgsl); a section in `library/notes/passes/paper.md`
  (a graded wash is a density field, not a lamp; the drag carries edge terms; floor a fitted density).
- Gaps: `paint-wash` (a wash whose density is a fitted surface, as data), `jpeg-blocks` (compare's colour 0.71: the
  photo's 8 colour clusters against our 6).
- Shell guard: one refusal (`2>$null` read as a variable file target); not retried, the script ran without the redirect.

## arena-2601514: the Phobos net poster (cut-and-fold, Maxridge)
- Piece `sketches/score-diagram/2601514-phobos-net` (document, full size 2369 x 3145). Label: *a crater field as a
  height layer (four power-law scales of soft, elongated bowls and banded grooves) under relief, cut by a traced net*.
- Process: the relief is a height layer (`craters.wgsl`: four scales of jittered cells, soft bowls -(1 - d^2)^2 with a
  faint rim, elongation, wandering grooves warped hard, low swells, a 2.5 px roughness for grain) under `relief`
  (azimuth 315, elevation 30, strength 60, albedo #a4a4a4). The net's outline is traced (`measure/net.py`: the largest
  non-white region, holes filled, Moore-traced, smoothed, RDP 0.6 px: 1 253 points) into a mask layer; `sheet.wgsl`
  puts the relief inside it. The red and orange edges are the outline's own runs, classified by the colour just inside
  it; the graticule and the magenta route are traced to centre lines by `tools/trace.py --dark` on colour masks; corner
  dots, notch rings and the green pins are circles on detected blobs (filtered by size: the green "m." letters measure
  like pins); labels are Arial glyphs on their ink boxes, the poles and pins bold Georgia. `measure/build.py` writes the
  document from `measure/net.json` and `measure/params.json`.
- Source recorded: the outline, edge runs, dots, label boxes, graticule and route are the reference's (no people);
  the relief is generic (the verdict's blocker). With placed geometry it would be ~40.
- Rounds: 0.801 (graticule cut to pieces by my length filter, one groove direction) -> 0.836 -> 0.883 -> 0.874 (albedo
  too light) -> 0.900 / 0.769 -> 0.876 (strong swells) -> 0.889 / 0.772 -> 0.870; round 7 restored and confirmed by one
  capture past the box.
- Made: `recipes/score-diagram/crater-net` (+ craters.wgsl, sheet.wgsl, the four path files); a new note
  `library/notes/passes/relief.md` (the bowl's profile decides the look; flip the azimuth before the heights; albedo
  sets the mean; swells are slopes too).
- Gaps: `map-data` (Phobos's own relief, 12), `crater-field` (now inline in crater-net; a generator would take counts,
  a size law, rim, elongation, grooves), `tone-trace` (net.py is that tool for one picture: worth a tool).

## arena-25926722: Bruno Munari, xerografia originale (1968), "spostamenti di foto"
- Piece `sketches/xerox-print/25926722-slid-city` (document). Label: *the original slid on the glass while the bar ran:
  each strip of the copy sees it where it lay (effect/scan-sweep), then a steep toner curve*.
- Process: the copy's stepped top edges at the left (the print's top at 325, 225, 145, 28 px) say it was a scanning
  copier and the print moved between bar positions: each strip of the copy saw the print at another place, the bar's
  width averaged the moves into ghosts and white smears, the lid showed where the print was not. Not the verdict's stack
  of lightened copies (that prints a tower only where every copy is dark). The original is a STAND-IN aerial city
  (`city.wgsl`: towers in three layers, window grids and window columns, shadow sides, setbacks, a vanishing point
  below, traffic in two avenues, uneven light), slid by `effect/scan-sweep` (six steps, 80 px slides, a 60 px bar, the
  print's rounded corners, the lid 0.54), cut by `drum.wgsl`, a steep continuous curve (no screen: copyGeneration's
  random screen printed the lid as speckle). Pencil captions in the base hand, blur 0.3, `effect/scan-grain`.
- Rounds: 0.752 (speckle) -> 0.675 (too grey) -> 0.813 / 0.53 -> 0.683 / 0.0 (dark-wall facades, cars everywhere) ->
  0.751 -> 0.742 (wide slides burn the narrow steps white) -> 0.748 -> 0.804 / 0.553. Then the inline sweep became the
  plugin and the piece was captured once through it: 0.806 / 0.553 (the same picture; sweep.wgsl stays as the record).
- Made: plugin `plugins/effect/scan-sweep` (checked: its test, 5 tests, its example captured): `["scanSweep", { steps:
  [[at, ox, oy], ...], slide, bar, size, corner, lid, axis, samples }]`, the exposure of a moved original on a scanning
  copier; it closes the verdict's `scan-sweep` gap. Template `recipes/xerox-print/slid-copy` (+ city.wgsl, drum.wgsl).
  A section in `library/notes/passes/copyGeneration.md` (an analog copy is continuous tone).
- Gaps: `photo-content` (the photograph of Manhattan, 18: the stand-in is a CG skyline, so the region map is low),
  `copy-smear` (the long diagonal smears of a print dragged while pressed).

## The lane's lessons
- **What carried the batch**: measuring before tuning (row and column means, zone means, a log-colour fit; the edges by
  sub-pixel crossings and by coverage, never by the darkest pixel's index); tracing what is geometry (outlines, edge
  colours, graticules, routes through `tools/trace.py --dark`, dots by blob size) with the source recorded; `paper`
  with `inks` for washes; `relief` on a height layer; continuous-tone curves for analog copies; and asking what the
  machine did (a lamp or the paint; a stack of copies or a moving bar) before choosing the atoms.
- **The scan & relief verdicts**: the lane is three processes plus a photograph step. A photographed painting is washes
  (now banded-wash and graded-wash), a relief map is a height layer under `relief` (crater-net), a copier piece is an
  exposure plus a drum (thread-on-copy, slid-copy). The content is the cap: Phobos's surface and Manhattan are
  photographs.
- **What misled**: the Martin verdict's "vertical brush streaks" again (horizontal brushwork with three or four
  vertical drags); the Munari verdict's "image systems at offsets combined with lighten" (a scanning bar, not a stack);
  copyGeneration on an analog copy (a screen where there is none); a brighter relief albedo (the mean moved, not the
  contrast). Notes left: `library/notes/passes/paper.md`, `library/notes/passes/relief.md` (new),
  `library/notes/passes/copyGeneration.md`.
- **Manual lines unclear or wrong**: `sketches/_template/sketch.js` imports `../../lib/...`, right for the template's
  own depth; a piece copied by hand into `sketches/<family>/<id>/` needs `../../../lib/...` (the file's comment says
  so, I copied it without reading it: the first Phobos capture waited 120 s on a 404 and failed). `recipes.mjs new`
  writes the right depth; worth a line in the brief's step 3 that a hand-made piece must not copy the template's
  sketch.js. compare's stroke deltas ("add tremor", "more strokes") fire on a photocopy's window grids and a map's
  graticule: ignore them there, as on photographs.
- **For the integrator**: the plugin gate rebuilt the library index before `slid-copy` was written: run
  `node tools/library.mjs build`. The `measure/` folders hold regenerable intermediates (masks, crops, side-by-sides,
  look.txt); 2601514's raw traces (`graticule.path`, `route.path`) are superseded by the `_clean` ones; 1240485's
  `banded-wash/load.wgsl` (copied by `recipes.mjs new`) is unused; 25926722's `sweep.wgsl` is the inline version the
  plugin replaced. One shell-guard refusal (`2>$null`), not retried. Captures past a box: one restore check on 2601514,
  one capture of 25926722 through the plugin, one gate capture of the plugin's example.
