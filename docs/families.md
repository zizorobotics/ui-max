# Families

Every piece in `collection/manifest.json` has a `family`: a group by look, like the reel's channels.
Sheets: `collection/_sheets/families/<family>.png`; the calibration set is `collection/_sheets/_calibration.png`.
Re-render with `python scraper/sheet.py --families`.

History (all 2026-11-03): 8 families from the first hand sort of 383 pieces; the review pass brought the
collection to 498; 5 more families split out of the first 8, making 13; then `soft-3d` was folded back
(its particle sculptures duplicated `particle-matter`) and `fourth-wall` took its place, picked by the user.

Tags that cut across families: `fourth-wall` (the feel of that family, wherever it turns up), `fav`
(pieces the user singled out) and `bonus` (25 standouts outside the calibration set, sheet:
`collection/_sheets/_bonus.png`: good candidates for remixes and later batches).

| family | pieces | the look | what makes it hard to recreate |
|---|---|---|---|
| `score-diagram` | 89 | graphic scores, scientific figures, hand-drawn systems; black line on aged paper, or white line on black | the scan: paper tone and fibre, ink bleed and uneven line weight, slight skew, the handwriting |
| `particle-matter` | 47 | dust, sand and smoke streams, point clouds, granular particle sculptures, matter breaking apart | sheer count plus soft depth, motion blur, light scattering in volume; smoke-like softness |
| `type-ascii` | 41 | ASCII and text-as-image, letters from dot grids, generative / kinetic type, 1870s newsprint "ASCII" ads | glyph rendering at small sizes; newsprint ink spread |
| `dither-1bit` | 33 | ordered and error-diffusion dithering, stipple engraving, 1-bit animation | stipple that follows form (needs a lit 3D or depth source underneath); motion without the pattern crawling |
| `glitch-signal` | 32 | CRT / VHS, slit-scan, pixel sorting, datamosh, face streaks, test cards | real artefacts are structured (scanlines, chroma bleed, block compression, tracking); random offsets look cheap |
| `line-geometry` | 24 | warped grids, op-art, contour lines, radial line forms, wire meshes, plotter drawings | mostly tractable; the warp field has to feel continuous, and the line weight has to look drawn |
| `xerox-print` | 29 | photocopy art, colour xerox, halftone and riso print, scanned grit | the noise and grunge: toner clumps, streaks, threshold edges, paper texture, misregistration |
| `chroma-field` | 23 | soft gradients and colour fields, grainy blurred colour, marbled colour, latex and liquid | banding-free gradients plus film grain that varies with tone; glow and bloom |
| `zine-flyer` | 21 | demoscene and punk flyers, disk covers, stickers: hand-drawn, cut-and-paste, mostly black and white | hand-drawn line and lettering; the collage seams; photocopy degradation |
| `chrome-logo` | 16 | 90s demoscene wordmarks: bevelled chrome, raytraced 3D letters | environment-mapped metal lighting, bevel normals, hand-drawn letter shapes |
| `editorial-poster` | 15 | Swiss and Japanese modernist posters: scattered type, grids, white space | layout and type choices, not texture; restraint |
| `pixel-1bit` | 13 | 1-bit pixel art: characters, portraits, game scenes, sprite sheets | hand-placed pixels; reads as drawing, so it needs a pixel-art pipeline, not a filter |
| `fourth-wall` | 6 | shapes that don't feel like they're in the 3D world: banded knots, sliced tori, twisted tubes, warped wire sheets | real 3D (SDF raymarching or meshes) cut into bands or slices; the line field around the form has to bend with it |
| `off-target` | 109 | site screenshots, workshop photos, brand mockups, fintech UI, plain illustration | not code-art; kept on disk, left out of calibration and recreation |

## Review pass (2026-11-03)
`scraper/review.py` staged 886 candidates from the 15 strongest channels (evenly across each channel's
history, links skipped, 78 duplicates dropped automatically). Claude picked 124; the user then re-picked
the Notations & Graphic Scores grid and asked for a stricter Graphic Notation, leaving **115 new pieces**
(sheet: `collection/_sheets/_review_2026-11-03.png`).

What the review showed:
- The user rated the 1-bit channels the best. In scores and diagrams they prefer clean geometric figure
  diagrams, soft or noisy pieces and outliers over dense aged-paper scans; avoid stacking one series.
- *Patterns / Dithering* drifts into general infographics (knives, monkeys, piercings) after its first
  few hundred blocks: only 6 of 80 candidates kept. Don't deepen it further.
- *Demoscene Logos* (near-identical chrome wordmarks) and *Brooklyn Daily Eagle* (whole newspaper pages)
  are repetitive; a handful of each is enough.
- *Fun motion / particles* is half product commercials (sand, Chanel); keep only the particle dynamics.

## Off-target, by channel
Most off-target pieces come from a handful of channels. Don't deepen these; prune them if space matters:
data-visualization-_kgxvme8x-s (11 of 11), creative-technologies (9/10), generative-design-history (8/10),
powered-by-p5-js (8/10), ascii-ps00gkj7h6g (8/10, brand mockups), procedural-aesthetics (8/10, illustration),
generative-grn2fc5wch4 (7/10), graphic-scores-and-experimental-notation (7/10, web pages).

The strongest channels (nearly all on-target): graphic-notation, notations-graphic-scores, diagrams-without-context,
diagrams-of-thought, 1-bit-animations, 1-bit-pixel-art, patterns-dithering, fun-motion-particles,
particles-iqyk9i8fgfe, glitch-6l4oe1s6un0, xerographies-photostat-photocopy-xerox, demoscene-logos,
demoscene-papers, generative-typography-zrglr21ms6a, early-ascii-art-in-brooklyn-daily-eagle-1873-74.

## Calibration set (78)
Six per family (`"calibration"` in the manifest is the role):
- **trio**: three look-alikes. Tune the family's effect kit on the first, then run it on the other two
  with as few changes as possible. That tests whether the kit captures the look or was fitted to one image.
- **easy / medium / hard**: three different pieces from the same family, to test how far the kit stretches.

| family | trio (look-alikes) | easy | medium | hard |
|---|---|---|---|---|
| line-geometry | radial white-line forms on black (dot swirl, ring of circles, starburst) | warped grid gif | cyan contour maze | wire-mesh terrain |
| score-diagram | white-line scientific diagrams on black (1890s–1900s) | diamond elements diagram | fan-of-lines score scan | Xenakis glissandi scan |
| chroma-field | grainy blurred colour (noise gradient, blurred portrait, soft red/blue) | melting gradient UI | dark orb bleeding on paper | marbled colour swirl |
| fourth-wall | banded and sliced tubes (coiled tube, sliced torus, trefoil knot in a line field) | green warped wire sheet | twisted line cube | sliced shell surface (PI-SLICES) |
| particle-matter | warm gold dust on black (cluster, stream, spiral) | neon point-cloud road | smoky grey mass | scanned statue point cloud |
| dither-1bit | dotted round forms (stipple burst, grain ring, dither ring) | 1-bit wave lines | dithered particle burst | stippled sphere on rock |
| type-ascii | letters built from dot grids (dot alphabet, dotted serif, R on dots) | type on a curve | "Yep. Okay!" warped type | 1873 Brooklyn Daily Eagle page |
| glitch-signal | CRT screens (rainbow swirl, scanline portrait, rolling figure) | cyan smears | slit-scan streaks | face pixel-streak |
| xerox-print | Sonia Landy Sheridan colour xerox (three works) | Anni Albers line study | blue halftone page | Maria Lai scanned relief |
| pixel-1bit | 1-bit anime portraits | lone character sprite | house scene with props | *Return of the Obra Dinn* title screen |
| chrome-logo | grey chrome wordmarks on dark (Rebels, Scoopex, BSS) | Interference (flat, blocky) | purple chrome | 3D letters on a checkered plane in space |
| editorial-poster | scattered-type Swiss posters on white | minimal line poster | KUNST black-and-white poster | Kamekura exhibition burst |
| zine-flyer | black-and-white hand-drawn flyer covers | Hitmen repeated sticker | Mail Madness patterned cover | photo-and-letter collage |

`fourth-wall` holds exactly its six calibration pieces. Eight more with the same feel carry the
`fourth-wall` tag in their own families: the green/red topological surface and the rotating-squares
spiral (line-geometry), a toroidal smoke swirl and a neon ring (particle-matter), and four diagrams
(hyperboloid, map-projection surface, wormhole sheets, the "Beginning/End" spacetime torus).

The noir scientific diagrams (white line on black, about 16 pieces inside score-diagram) could still
split out on their own; the score-diagram trio already uses them.
