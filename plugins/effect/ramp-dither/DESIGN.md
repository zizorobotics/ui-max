# effect/ramp-dither

## What it makes
Hand-shaded pixel art in colour ranges: every material of a 90s Amiga picture has its own short ramp of the palette
(a crystal's eleven violets, a ground and its shadow, a cream face, a teal wall), and a pixel is only ever one of the two
neighbouring entries of its own ramp, mixed by an ordered screen (a 2 x 2 checker halfway between them, 1-in-4 and
3-in-4 near either end) on chunky cells. Built for the demoscene logos of the chrome & bevel lane: arena-32412198 (the
UNDERGROUND LABEL shard ring: violet facets, a checker-dithered dark facet, soft shadows whose edge is a one-pixel
checker of shadow and ground) and arena-32412051 (SCOOPEX: cream faces in a fine checker of two creams, teal-grey walls).

## The process
A Deluxe Paint artist shading with ranges: they pick the range that belongs to the surface (the crystal's violets, the
floor's two navies), find where the light puts the surface on that range, and where it falls between two entries they
lay the two colours down in a regular dither, never a third colour, never a colour from another range. Here the lit
picture (a raytrace, a shader, a text3d) comes in as the step's source; per cell (`cell` px, one art pixel) its colour is
placed on the nearest ramp segment in OKLab (the segment between two neighbouring entries, the closest of all ramps), the
position t along that segment (0 at one entry, 1 at the next) is compared with the cell's place in an ordered Bayer
matrix (`dither` bayer2 | bayer4 | bayer8 | none), and the cell takes the upper entry where t beats it, else the lower.
`hold` keeps the entries flat (t under `hold` or over 1 - `hold` snaps without a dither, as an artist leaves large flat
areas and dithers only the transitions); `bias` leans every transition one way; `reach` (OKLab distance) leaves colours far
from every ramp untouched, so one step can shade some materials and pass the rest. A colour given alone is a ramp of one
(a white type, a black ground): every pixel near it becomes exactly it.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "ordered dither between two neighbouring colours of a ramp"`: passes/dither (Bayer 8 x 8
  to n grey tones), passes/amiga (an ordered offset, then the nearest colour of one listed palette), rules/colorRamp (a
  particle's colour over life), templates/dither-ring.
- `search "palette ranges per material hand shaded pixels"`: systems/pixels (pixel art transcribed as data: no lit
  source), passes/errorDiffuse (per-channel levels or 1-bit; its note says a colour dither is not a gif's palette),
  passes/amiga, generators/handCircle.
- `search "posterize quantize levels palette"`: passes/posterize (n even grey-looking tones), passes/gradientMap (luma
  through one ramp, `quantize` bands it with no dither between entries), passes/amiga, passes/errorDiffuse.
- `search "faceted crystal shards ring soft shadow"` and `"thin pixel font capitals bitmap"` (the reference's other parts):
  systems/shape, passes/pixelScale, systems/pixels; nothing on ranges.
The closest is `amiga`, and it is what the chrome recipes use: it adds the Bayer offset to the colour and snaps to the
nearest entry of ONE global palette. On a logo palette of 15 close navies and violets that breaks the ranges: the soft
shadow's penumbra between ground #1f1f2f and shadow #131727 lands on the crystal's #1b1b27 (nearer to the midpoint than
either end) and comes out as a band, not the one-pixel checker of the original; a lit cream face near a teal wall can
dither into teal. The gap is the researcher's `hand-shaded-pixels` tag (arena-32412198, arena-32412129, arena-32412050),
a finishing step, so it cannot be inline in a document.

## Cost
One full-screen pass: one texture read per pixel (four with `filter: "box"`), a bounded loop over the ramps' segments
(at most 63, three-vector math each) and one 2 x 2 to 8 x 8 Bayer lookup. About 0.05-0.1 ms at 1280 x 960.

## Refuses
It makes no colours of its own (the ramps are the piece's palette, measured or chosen), does not diffuse error (ordered
screens only: the Amiga range look, a still image stays still), does not anti-alias (a cell is one entry), and takes no
material mask: a pixel's ramp is the one its colour lies nearest to, so keep two materials' ramps apart in colour or
shade them on separate layers through `finish` systems. Not a general palette quantiser (`amiga` is).
