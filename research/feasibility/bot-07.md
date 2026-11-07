# Feasibility, bot 07: signal & glitch, then scan & relief

42 references (33 signal & glitch, 9 scan & relief), judged against the engine as it is on 2026-11-07. One file per
reference in `research/feasibility/items/arena-<id>.json` (`"bot": 7`); traces for the 14 gifs that had none in
`research/feasibility/traces/`. Research only: no GPU tool, no browser, git read-only.

## Counts and mean expected score

| vibe (primary) | n | now | close | partly | not-yet | mean |
|---|---|---|---|---|---|---|
| signal & glitch | 33 | 0 | 12 | 12 | 9 | 47.3 |
| scan & relief | 9 | 2 | 2 | 3 | 2 | 53.4 |
| **all** | **42** | **2** | **14** | **15** | **11** | **48.6** |

By any vibe tag (an item counts once per vibe it carries): signal & glitch 34 items, mean 46.6; scan & relief 9, 53.4;
colour bloom 7, 45.7; flat editorial 3, 72.0; op & warp 3, 61.0; toner & grit 3, 47.7; dust & smoke 2, 61.0; noir line
2, 58.0; 1-bit & stipple 2, 57.0; type as matter 1, 52.0.

Levels: inline 23, foundation 17, recipe 2. Confidence: high 7, medium 19, low 16.

Read against `docs/vibes.md`: the table's signal & glitch "now 66" rests on one abstract reference (the slit-scan smear,
which is in this slice and still sits at 66 with its recipe). Across the vibe, about half the references are processed
footage or photographs: the 8 filmed ones average ~31 (18–55) and the 11 with photographed subjects average ~45. On today's
engine the vibe as a whole is nearer 47. Scan & relief's 40 holds for its xerox half (Smith 31 and 38, Munari 45, Lai 60). The two Agnes Martin paintings
(83–84) are flat editorial in practice, and they lift the mean to 53.

## Top gaps (items affected × points)

| rank | tag | kind | items | total points | smallest addition |
|---|---|---|---|---|---|
| 1 | `photo-content` | content | 15 | 227 | a public-domain stand-in photo pack (portraits, profiles, a crowd from behind, an aerial city, objects); documents already load images, so this is content only. A stand-in face is a different person: the points assume a likeness of kind, not identity |
| 2 | `video-footage` | content + engine | 8 | 185 | a frame-sequence source in documents (an `images` entry with `frames`, or a `sequence` system sampled by time) plus a stand-in footage pack (portrait turns, walkers, a dancer) |
| 3 | `map-data` | content | 2 | 32 | Natural Earth coastlines as SVG paths and one DEM tile per relief, as a content pack for shape/strokes and `relief` |
| 4 | `datamosh` | engine | 3 | 30 | a `mosh` / macroblock step: quadtree blocks, per-block motion vectors, a stale source (the previous output or a layer), drivable from 0 (clean) to 1 |
| 5 | `time-displacement` | engine | 4 | 24 | a `history` system in documents: N past frames of a layer, read per pixel at `t - delay(x, y)` (strips, rows, a centre slit-scan moving outward) |
| 6 | `tone-trace` | tool | 2 | 21 | a tracer (like `pixelgrid.py` for pixel art) that prints a picture's flat tone regions and outlines as polygons for a shape system |
| 7 | `mesh-import` | engine | 3 | 17 | glTF/OBJ into the lit / instances path, or `bakeSDF` from a document |
| 8 | `gan-imagery` | content | 1 | 15 | none in the engine (stand-in paintings at best) |
| 9 | `typeface-missing` | content | 2 | 13 | stand-ins (Bahnschrift condensed, Arial); squarish outline capitals written with the strokes `text` generator |
| 10 | `lidar-scan-emitter`, `signal-ringing`, `scan-sweep`, `scene-layout` | engine / content | 1–2 each | 10 each | a ray-hit emitter `{ origin, elevations, steps, scene }` with a colour-by-distance rule; `vhs` ringing `{ amp, frequency, decay }`; a scan step (row y reads time t0 + y · speed, per-channel offsets); layouts by eye |

Ranked by engine work only, the cluster that matters is **footage + history**: a sequence source, a `history` system
and a `mosh` step together are the engine half of `video-footage`, `time-displacement` and `datamosh` (9 distinct items).
Footage content would still cap those items until a stand-in pack exists. The single engine additions that would
lift a build without new content are `persistent-layer` (a document layer with `keep: true`, the never-erased window
trail, 8 pts), `scanline-displace` (Rutt–Etra raster lines reading a layer's luma, 8), `worm-line-field` (a worm/RD field
steered by a layer, 8), `cell-extrusion` (walls on a tiling's edges with per-instance height, 8), `sdf-system` (ctx.sdf as a
document system, 5) and `layer-slices` (one image system cut into bands or strips, each with its own offset or delay, 2
items).

## Five to build first

1. **arena-1240484**, Agnes Martin *Gratitude*: 84, `now`, foundation (shape fills on measured edges plus a faint
   vertical brush-streak layer; start from `kunst-tunnels`' approach).
2. **arena-1240485**, Agnes Martin, two black squares: 83, `now`, foundation (same build; a more mottled wash).
3. **arena-18836722**, five brain signals as columns: 74, `close`, foundation (strokes traces from a bot script,
   rotated glyph labels, gradient-band shapes, bloom).
4. **arena-358141**, camera test chart: 70, `close`, foundation (rays, rings, steps and patches as shape data; draw
   half and turn it 180° with an image system; many marks to measure).
5. **arena-2097570**, slabs sliding like drawers: 68, `close`, foundation (lit slabs as gradient shapes, one image
   system per slab with an offset driver, strands drag, silver grain).

Next in line: arena-263741 (66, its own recipe `noise-smear`), arena-1513761 (66, dash bands: one shader system),
arena-258400 (66, `noise-drag` field through `pixelate` circles on white), arena-999878 (64, strip delays over an abstract
source), arena-2559816 (62, feathered face shapes under `errorDiffuse` random with `animate: 1`).

## Not recreation material (and why)

- **arena-1985594**: neural-network landscape morph. The imagery is a trained model's output; no process makes it.
- **arena-4279939**: commuters' smeared feet, and **arena-489960**: datamoshed walkers. The pieces are street and park
  footage; nothing procedural survives without the footage.
- **arena-22564883**: press photograph of a pilot's studded helmet. Only the idea (domes repeated over one shell) is a
  process.
- **arena-4957490**: flatbed scan of a real branded bottle. The object and its label are the content.
- **arena-27635060**: a scientific figure, half of it a world map and a DEM: data, not a picture process.
- Footage of people whose process is stealable but whose piece is the footage: **arena-1005854** (sliced face),
  **arena-162609** (slit-scan skipper), **arena-2823074** (dancer on pixel strings), **arena-4147437** (glitch fade).
- The calibration lace piece **arena-34106289** stays at ~31 for the same reason: the face is a photograph.

## Manual and brief: unclear, wrong or missing

1. **Wrong (brief): `analyze.py arena-<id> -o …` ignores `-o`.** With an `arena-` target, `tools/analyze.py` (lines
   492–501) writes `trace.json` into the collection item folder whatever `-o` says; `-o` is honoured only for a file
   path. Two of my first runs did that and created untracked
   `collection/arena/glitch-6l4oe1s6un0/1005854-tumblr-oolvgyc1t61qzuq4lo1-500-gif/trace.json` and
   `collection/arena/generative-grn2fc5wch4/162609/trace.json`. I stopped the batch, re-ran every trace by path
   (`python tools/analyze.py collection/<dir>/original.gif -o research/feasibility/traces/arena-<id>.json`), and tried to
   delete the two strays. The shell guard refused the delete. That refusal is final, so both files are still there for
   the user to remove. Other bots hit the same trap: when I checked, untracked `trace.json` files had also appeared for 1890062,
   981117, 195583, 179929 and 179932. By the end of my run another session had patched `tools/analyze.py` in the working
   tree (uncommitted) so that `-o` is honoured for an arena id too. The strays written before that patch still need
   removing.
2. **Missing (engine-for-bots, signal & glitch).** Documents have no frame history: no slit-scan, no per-row or per-strip
   delay, no feedback, no never-cleared layer. A `trailField` only adds particle deposits (blur · decay + deposit), so
   copies cannot occlude older ones. `ctx.history()` with `slitscan` and `trail` exists in code pieces
   (`lib/engine/feedback.js`), but the manual never names these methods. One line under the vibe would save a build bot
   a search. With an abstract or procedural source the delay is free: evaluate the source at `t - delay`.
3. **Missing (finishing kit).** `glitch`, `vhs`, `crt`, `scanlines` and `pixelate` are listed by name only. Their
   parameters are in `post.js`: `pixelate` `shape: "circle"` + `paper` (LED or printed dots); `glitch` `blocks, shift,
   amount, split`; `vhs` `wobble, noise, bleed, tracking`; `crt` `lines, beam, mask, curve`; `scanlines` `axis: "x"`.
   Add one line each to the manual.
4. **Unclear (distance fields).** No `sdf` document system exists: raymarched scenes are code-piece only, apart from
   `text3d` and its ≤ 6 props. `instances` share one size, so per-instance heights (extruded cells) need a code piece.
   The manual reads as if both were available in documents.
5. **Missing (particles).** `colorRamp` runs over life only, and no rule colours by distance from a point or by depth
   (LiDAR, depth-coded clouds). It is a one-line inline rule, but bots will look for it.
6. **Analyzer false positives worth a hint.** On arena-1005854 a tumblr watermark comes back as "1 five-line staff". On
   arena-4147437 the gif is called 1-bit/duotone because most frames are blank white.
7. **Vibes table.** As above: signal & glitch "now 66" describes its abstract half; the footage references average ~31
   and the photographed ones ~45.
   `video-footage` and `photo-content` deserve the same weight in the vibe's "cap" as pixel sorting and datamosh.

## Notes for build bots checking these numbers

- Two calibration references are in this slice and anchor the predictions: arena-263741 (`noise-smear`, measured 65 →
  predicted 66) and arena-34106289 (`lace-relief`, measured 30 → predicted 31).
- Where the subject is footage or a photograph, my scores assume a procedural stand-in drawn in 30 minutes. A stand-in
  photo or footage pack would move them by the points given under `photo-content` / `video-footage`, but not to identity.
