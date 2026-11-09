# effect/shear

## What it makes
Type, or any layer, slanted by a skew rather than turned: an italic made from an upright face by sliding every row
sideways (the stems lean, the tops and the baseline stay level), and a word whose baseline climbs by sliding every
column up (the stems stay upright, the tops and the bottoms slope together). Built for arena-179934 (a Kab/Usine
concert poster, 2010): TALI in condensed italics and BAM! sheared tall, both by the same angle, measured off the poster:
13.3 degrees (0.236 px per px; the stems of TALI lean 0.234-0.236, the tops and bottoms of BAM! rise 0.235-0.238 with
upright stems), and arena-179932 (the same series) shears its date 20.04 the same way.

## The process
A designer sets a word upright and slants it with the skew tool of a drawing program, or a paste-up artist slides
the lines of a phototypeset word along a ruled diagonal: every row of the word moves sideways by an amount that grows
with its height (a horizontal skew, the italic), or every column moves up by an amount that grows with its distance
along the line (a vertical skew, a climbing baseline). Nothing turns and nothing is redrawn: the letters keep their
own strokes, and the edges parallel to the skew stay exactly where the face put them.

The step reads its source back through that map: the output pixel p shows the source at
q = origin + K^-1 (p - origin), K = [[1, tan ax], [tan ay, 1]], which is the shape system's own `skew: [ax, ay]` about
`origin` (lib/engine/shapes.js: x' = x + tan(ax) y, y' = tan(ay) x + y), so a skew measured for a shape and for a
layer read the same. One bilinear read per pixel: a skew along one axis moves pixels along that axis only, so the
edges along that axis stay exact and a slanted edge is the source's coverage ramp moved by a fraction of a pixel. In a
`finish` system on a layer of glyphs it slants that layer alone; in a document's `post` it slants the whole frame.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "type sheared vertically leaning letters baseline climbing"`: templates
  letters-yep-okay and yep-okay-warp (warp pushes a layer through noise or curl fields, never an affine skew),
  tipped-letters (text3d letters tipped in 3D about themselves), letters-possessed, generators/text, passes/warp.
- `node tools/library.mjs search "letters on a rising staircase per letter boxes knocked out of discs"`: palm-riso,
  systems/glyphs (box fits and per-glyph offset, rotate and scale; no skew), tipped-letters, ring-wave.
- `node tools/library.mjs search "skew shear uv glyphs layer image system"`: systems/image (rect, crop, flip, rotate,
  scale, offset: no skew), systems/glyphs, plugins system/stamp and system/ribbon (text along a path, not a slant),
  system/raymarch, thread-on-copy, copyGeneration.
- The shape system has `skew` per shape, and `paper` has a `skew` that turns the sheet (a rotation, not a slant):
  neither slants glyphs or a layer. The verdicts of arena-179934 and arena-179932 name the gap (`type-shear`: "skew:
  [degx, degy] on the glyphs block and on the image system"); until the engine has it, a layer read through this step
  is the same thing as data, and an inline shader per piece is what it replaces.

## Cost
One full-screen pass at the source's resolution, one bilinear texture read per pixel, no loops; the frame of
arena-179934 runs two of them (TALI and BAM! on their own layers) in under 0.01 ms each.

## Refuses
- It does not turn, scale or move: the image system does those (`rotate`, `scale`, `offset` about an `origin`).
- No perspective or keystone (each row or column moves by the same slope), and no per-letter skew: one skew per
  source; letters slanted differently go on their own layers.
- It does not composite: the result is a layer (`finish` with `into`) or the frame; lay a coverage layer on with the
  `finish` system's `blend` or a shader of the piece (arena-179934 mixes its coverage in display values there). A
  `finish` without `into` lays its result **opaque** unless told otherwise: a sheared layer of black type then blacks
  out the frame (the first example capture did); give it `"blend": "alpha"` (the example does).
- Outside the source it reads the nearest border pixel (the sampler clamps): a layer's border is transparent, a whole
  frame repeats its edge into the corners the skew uncovers.
- No sharper resampling than bilinear: a slanted edge is at most a pixel softer than a drawn one; skews above 60
  degrees are refused (tan grows fast and the read stretches the source).
