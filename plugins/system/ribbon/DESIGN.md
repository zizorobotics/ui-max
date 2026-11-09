# system/ribbon

## What it makes
Bands dragged along drawn paths and filled by their arc length: a line of type that rides the band like a brush (it keeps
its side of the band, so it reads upside down where the path turns back), racetrack stripes running along the band, a
colour tape whose ramp repeats along it, or a plain colour; each band drawn on by a share of its length, with square ends
where the mouse went down and where it is now. Built for arena-9600294 (THIS & THEN: a drawing tool whose brush is a word,
a haiku, a racetrack or a gradient tape); the lane's other ribbon and type-on-a-curve references need the same move.

## The process
A mouse drags a brush. The path it leaves (points, smoothed through them by the engine's curves) is the band's spine; the
brush is a strip set once (glyphs drawn into a layer, the strip's ink box and its period named), and every pixel of the
band asks two questions of the spine: how far along it is (arc length) and how far across it, signed (+ on the left of
travel, where the letters' tops are). The strip is read at (arc length, distance across), scaled so its cap height fills
`height` of the band, and repeated every `period`; stripes are the distance across folded into lines; a tape is a ramp of
colours over the arc length. Drawing on is the share of the spine the mouse has reached: nothing past it, a square cut at
it. The spine is fixed data (the gesture), so the WGSL is generated per document with the spine as a table and one block
per band, and every band's `draw` and `phase` stay live numbers (drivers: a gesture's timing, a strip that slides).

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "text along a path ribbon band"` → generators/text, templates/band-stairs,
  letters-yep-okay, rules/morph, systems/strokes, plugins/system/stamp; `"type following a curve brush"` → systems/glyphs,
  passes/warp, letters-yep-okay; `"arc length band fill along a stroke"` → band-stairs, fields/fillField,
  plugins/system/stamp, systems/strokes, generators/text, systems/shape. What each lacks:
  generators/text (writes letters with a pen; does not set a strip along a path),
  systems/glyphs (per-glyph `arc` motion places letters on a circle only, not a free path, and cannot make the band),
  systems/shape (a polyline with `output: "field"` writes distance and arc length into a layer, but its distance is not
  signed across an open path, so a strip read from it mirrors about the spine), systems/strokes (stroke widths, dashes and
  trims along a path; no texture or ramp along it), plugins/system/stamp (one shape stamped at even arc length: copies,
  not a continuous strip; letters stamped one by one would not bend with the band), passes/warp (pushes a layer through
  noise, not along a path).
- The piece sketches/type-ascii/9600294-ribbon-text first did this as an inline shader system (generated WGSL beside it);
  the researcher's gap tag `text-on-path` names it for the lane, so it is a plugin.

## Cost
Per pixel, per band: one pass over that band's spine points (a bounded loop, at most 4096 points in all) for the nearest
segment, its signed distance and its arc length; one texture read for a text band. Eight bands with 864 spine points at
720 x 720 draw in about 0.3 ms on this machine. One full-screen pass, no extra textures, no history.

## Refuses
- Ordering inside one band: where a band crosses itself the nearer branch wins, not the later one (draw a second band for
  the later pass).
- Width that changes along the band, a twist in depth, a band seen in perspective.
- Placing glyphs one by one: the strip is sampled, so letters bend with the band and squash on the inside of a tight bend
  (as the drawing tool's do).
- Round ends unless asked (`ends: "round"`); antialiasing across the square ends.
