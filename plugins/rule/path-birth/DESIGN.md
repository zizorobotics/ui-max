# rule/path-birth

## What it makes
Grains laid along a drawn path in one go: a handful of sand thrown in an arc and frozen mid-flight (arena-5630819: a
dense lit band running in from the upper left and bending into a hook, wrapped in specks of spray), and any stroke of
powder, a trail behind a thrown thing, a comet's tail, a ribbon of dust that must be there from the first frame in a shape
measured off a reference.

## The process
The throw is applied at birth in closed form, as the lane does whenever the past matters (a stream pre-aged, a disc's arms
wound): where the grains are is what the arc did to them. Each grain picks a place along a Catmull-Rom curve through `n`
points `[x, y, z, half-width]` (`pts`, a vec4 list), in proportion to length × half-width (`byArea` 1: the band's density
stays even where it widens) or to length alone, and lies in the round section there: radius `u^edge` (0.5 uniform with a
crisp edge as packed sand has, larger a soft dense core), flattened along `up` by `depth` (a ribbon rather than a tube).
Its alpha follows veins: an fBm in path coordinates (along the path per point, across it per half-width), so clumps and
gaps run with the throw; the first `fadeIn` of the path fades in from `fadeFloor` (a hazy start). A share is thrown out
of the band: `spray` as specks (alpha `sprayAlpha`, distance beyond the band an exponential of mean `reach`) and `haze`
(finer, `hazeAlpha`, `hazeReach`), leaning toward +N (the left of the path's direction, the outside of a right-hand bend)
by `bias`, kept near the picture plane (`sprayDepth`: thrown toward a perspective camera they would be magnified into
rays) and stopped at `tailMax` means; it also spreads along the path by `scatter` times the distance it flew (without
that, each place throws along one normal line, and where the path bends the normals focus into bright cones, a caustic).
The band, the pick between band and spray, and the spray's direction and distance each come from their own random draw
(`rand1` of the seed under different keys). `speed` gives each grain a velocity along the tangent, so a piece can let the throw
go on (streak mode draws it as fibres) or keep it frozen.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "burst of tan sand frozen in a hooked ribbon with fine spray"`: `templates/ring-wave`,
  `rules/fadeInOut`, `plugins/system/ribbon` (bands dragged along drawn paths as a strokes-like system: filled bands, not
  grains), `templates/glitter-lanes` (grains kept on lanes by a post rule, along straight knees, from one point).
- `node tools/library.mjs search "grains born along a curved path with a radius profile and loose spray"`:
  `templates/strand-ring`, `templates/galaxy-threads`, `generators/rings`, `systems/shape`, `plugins/system/stamp` (copies
  of a shape along a spine), `plugins/rule/perforate`. No particles born on a path.
- `node tools/library.mjs search "emitter path points tension radius profile"`: `emitters/line` (a straight segment),
  `emitters/cone`, `emitters/torus`, `emitters/shell`, `generators/star`. The emitter shapes are a fixed set with no path;
  the researcher's gap tag `path-emitter` asks for exactly this ("births along its length with a radius profile").
- The piece first did it as an inline emit rule (`hook`); the gap tag names it, so it is a plugin.

## Cost
Once per grain, at birth: two bounded loops over at most 15 segments (the total weight, then the segment), one
Catmull-Rom evaluation, one fBm of 3 octaves when veins are on, three hashes. Nothing per frame.

## Refuses
It moves nothing after birth (the piece's rules do), draws no fold or twist of the band other than its veins, has no
per-point spray or alpha (one spray for the whole path: split the path into two systems for two), takes at most 16 points,
and does not trace a path from an image (measure it: `band.py` in the arena-5630819 piece reads a centre line and
half-widths column by column and row by row).
