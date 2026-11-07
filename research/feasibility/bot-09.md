# Bot 09: op & warp + colour bloom

35 references judged against today's engine (2026-11-07). Research only: no GPU and no builds. Each reference has its own file
in `items/arena-<id>.json` with `"bot": 9`. I wrote eleven new traces to `traces/` (see the warning at the end on how).

## Counts and mean expected score

| vibe (first listed) | refs | now | close | partly | not-yet | mean expected |
|---|---|---|---|---|---|---|
| op & warp | 21 | 2 | 13 | 6 | 0 | **62** |
| colour bloom | 14 | 1 | 7 | 5 | 1 | **56** |
| all | 35 | 3 | 20 | 11 | 1 | **60** |

Level that covers each one: recipe 1, values 1, foundation 14, inline 19, plugin 0. More than half need WGSL in the piece,
because many op & warp looks are "a field of lines or tiles, each moved by a formula", and documents can only move whole
paths or shapes.

Against `docs/vibes.md`:
- **op & warp: 62 here, 64 there.** The numbers agree.
- **colour bloom: 56 here, 72 there.** The vibe table says it "asks nothing new", but in this slice it is mostly not
  gradients. It is 3D renders (liquid, vinyl, a faceted blob, a voxel cube, displaced planes), photographs, video thumbnails
  and screen recordings with tool UI. Only the soft-field pieces reach 68–74: the printed blur, the heat-map halos, the
  orb, and the capsules. The estimate for this vibe should come down, or the missing 3D-surface systems should be added.

Two verdicts sit off their usual score band:
- `arena-205264` (78) and `arena-4000934` (74) are `now` because they are pure data, but they land below 80.
- `arena-35125532` (58) is `close` because nothing visible is missing; its composition is chance.

## Top gaps, ranked by points (summed over items)

| gap | items | points | kind | smallest addition |
|---|---|---|---|---|
| `photo-content` | 4 | 48 | content | none: photos of a face, a vinyl sheet, a floor, a journal figure's two photos. Stand-ins only |
| `local-motion-map` | 7 | 41 | analysis | analyze.py: per-cell or per-element motion over time (per-tile rotation, per-ring phase, tracked blobs, the displacement of a line screen), written as `per` tables or keys a formula can read |
| `ui-chrome` | 4 | 25 | content | shapes and small mono glyphs for tool panels and sliders (screen recordings of generators) |
| `segment-detect` | 2 | 16 | analysis | a tool that fits straight, tapered segments and prints them as shape capsules (ends, radii, end colours) |
| `typeface-missing` | 6 | 15 | content | stand-ins on measured boxes; list the CJK faces (Yu Gothic, Meiryo) in the manual |
| `figure-drawing` | 2 | 14 | content | traced vector of a character or doodle (an image-to-contour tool), else stand-ins |
| `tone-field-recovery` | 1 | 12 | analysis | read a line screen's local width and offset back into tone and height layers |
| `repeat-along-path` | 2 | 11 | engine | shape/strokes repeat along a drawn path: `{ path, count, align: tangent, spin, scale, colors }` |
| `glossy-heightfield` | 2 | 11 | engine | `relief` gloss: `{ roughness, specular, env stops }`, albedo from a layer |
| `over-under-weave`, `centreline-trace`, `orientation-mask`, `heightfield-mesh` | 1 each | 10 each | engine / tool | strokes `weave`; a centre-line tracer for any band; a mask taken from local stripe angle; a `surface` system (a grid mesh displaced by a layer or a formula) |

**Theme 1: reading local structure off the reference.** Six analysis/tool gaps belong together: `local-motion-map`,
`tone-field-recovery`, `orientation-mask`, `centreline-trace`, `segment-detect` and `local-convergence`. Together they
cover 13 items and 94 points. Today the analyzer measures global statistics. Op & warp pieces are fields where every
element carries its own value (an angle, a phase, a width, an offset). Turning those values into `per` tables is what
would move these pieces from "same family" to "same piece".

**Theme 2: line and shape fields as data.** 13 items and 86 points. Each is a small engine addition:
- per-copy formulas on shape `repeat` (`shape-per-copy-motion`); copies stamped along a path (`repeat-along-path`)
- per-point displacement of strokes (`stroke-vertex-displace`)
- strokes that fill below themselves to hide the lines behind (`hidden-line-stack`)
- line widths in world units, so lines thin with depth (`world-width-strokes`)
- lengthwise stripes along a stroke (`stroke-stripes`); over-under weaving (`over-under-weave`)
- a tube along a path, and lines on its surface (`tube-along-path`, `tube-surface-lines`)
- type rows whose heights follow a wave (`row-height-wave`); offsets with chamfered corners (`octagonal-offset`)
- a difference/XOR blend (`xor-fill`); shapes clipped to a rect (`shape-clip`)

**Theme 3: 3D surfaces in documents (colour bloom).** Seven items, 55 points (the tube is counted in theme 2 as well):
- `heightfield-mesh`, `sdf-document-system`, `voxel-volume`, `bent-plane-mesh`, `tube-along-path`
- `glossy-heightfield`, `cloth-folds`

Today these looks need a code piece or a hand-written raymarch.

## Five to build first

1. `arena-1160619`: half rings out of phase. **now, 85.** `ring-wave` with values changed: a rings generator, butt caps,
   trim [0, 0.5], `each.rotate` over i.
2. `arena-205264`: pinstripes rippling. **now, 78.** Strokes grid (~130 columns), a whole-image `warp` with noise
   amp [~6, 0], then a threshold.
3. `arena-981092`: a ridge rolling under stacked lines. **close, 76.** One shader system looping over ~100 lines front to
   back (hidden-line stack). Short, exact, measurable.
4. `arena-1012019`: plus tiles spinning back in. **close, 74.** Cross polygons on the plus lattice, with lagged quarter-turn
   drivers. The only hard part is the sweep's schedule.
5. `arena-4000934`: a blurred clip printed and rescanned. **now, 74.** Feathered OKLab blobs, `silver` re-rolled each
   frame, `pixelScale 2`.

Next in line:
- `arena-2318208`: sunburst through tiles, 72.
- `arena-47743789` and `arena-47743793`: capsule heaps, 70 each. Build one as a recipe and derive the other.
- `arena-29855773`: heat-map halos, 68; the trace's `gradient_stops` go straight in.

`arena-2122734` (72) is the colour bloom calibration reference itself. `orb-bleed` and `chemigram-run` already exist.

## Not recreation material (or only partly)

**Not recreation material:**
- `arena-6319978` (not-yet, 30): a photographed woman's face, melted. The face is the content; also needs
  edge-preserving smoothing.
- `arena-2030932` (42): a photograph of crumpled vinyl. At best a material study; cloth folds don't come from noise.
- `arena-170066` (38): one video frame of a filmed installation (open books with projected marbling).
- `arena-13137910` (45): a YouTube tutorial thumbnail. The visualiser itself is unseen; a share of the frame is the
  Blender logo and title type. Brand marks should not be copied.

**Partly:**
- `arena-1205215`: a journal figure. Two of its three panels are photographs.
- Four screen recordings of tools: `arena-9600275`, `arena-9601218`, `arena-9602123`, `arena-9602191`. Their art is
  recreation material; 25–35 % of each frame is tool UI and window chrome.
- `arena-47743789` and `arena-47743793` are thumbnails too, but there the artwork is the image, so they are fine.

## What was unclear, wrong or missing

1. **analyze.py ignores `-o` for `arena-<id>` targets.** Its `main()` writes `trace.json` into the collection folder
   whatever `-o` says; `-o` is honoured only when the target is a file path. Following the brief's command literally writes
   into `collection/`.
   - Seven untracked `trace.json` files appeared there at 21:54–21:55 today, during this round. They came from other bots;
     I created none and left them alone.
   - I ran `python tools/analyze.py <item dir>/original.gif -o research/feasibility/traces/arena-<id>.json` (preview.gif
     for the embed). That honours `-o` and gives the same analysis, without the trace's `id`/`family`/`role` fields.
   - Fix one line in analyze.py, or correct the command in the brief and the manual.
2. **False five-line staves.** Any regular structure is read as staves: a plus tiling, a graph-paper room, rings, a tile grid
   (30 staves), a stripe screen (20), UI text rows (9). The hints then tell bots to use the `staff` generator. A guard is
   needed, e.g. accept staves only when the five lines come in groups separated by gaps and do not span the whole frame.
3. **Other analysis gaps.**
   - `convergence` was null for a one-point-perspective room (`arena-1072168`).
   - For gifs over 120 frames the trace has no `timing` block, because frames are subsampled. The manual says a gif's
     timing is in the trace.
4. **The op & warp section of "By vibe" is thin.** It points only at the capsule lattice. It should name the routes this
   slice keeps using:
   - warp a line layer through noise (`warp` with no layer, then a threshold)
   - `hatch` with `field: 'phase'` for engraved, bent line screens
   - polygons with several contours, filled even-odd, for XOR circles
   - shape `rays` for bursts
   - one strokes system with `each` formulas (noise, mod and floor are available) for fields of turned elements
5. **The manual should state the limits plainly.**
   - In documents, strokes are rebuilt only when their geometry changes. Per-path affine motion is live; per-point motion
     is not.
   - Shapes have no `each` or `per` per copy.
   - The `reaction` system cannot drift; `advect` is code-only.
   - `asciiPass` exists in `text.js` but is not in the document finishing kit.
   - It is unclear whether `relief`'s `height` takes `"@layer"`, and its gloss is soft only.
6. **Fonts.** Japanese faces (Yu Gothic, Meiryo) are not listed. One poster here needs them.
7. **The verdict bands conflict with "now = data".** Data-only pieces can land at 74–78. I kept `now` where the whole piece
   is data and gave the honest score.
