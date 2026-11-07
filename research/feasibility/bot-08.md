# Bot 08: type as matter, chrome & bevel (39 references)

Research only (2026-11-07). One JSON per reference in `research/feasibility/items/arena-<id>.json` (`"bot": 8`); five new
traces in `research/feasibility/traces/` (the gifs that had none: 1310006, 2270682, 3360125, 9601857, 9602196).

## Counts and means

By the slice's primary vibe:

| vibe | items | now | close | partly | not-yet | mean expected |
|---|---|---|---|---|---|---|
| type as matter | 25 | 2 | 13 | 10 | 0 | 59.9 |
| chrome & bevel | 14 | 0 | 1 | 12 | 1 | 46.3 |
| **slice** | **39** | **2** | **14** | **22** | **1** | **55.0** |

By every vibe an item carries (an item counts once per vibe):

| vibe | items | mean | note |
|---|---|---|---|
| 1-bit & stipple | 3 | 77.0 | the dot-grid R, the period specimen, THANKS2000 |
| noir line | 3 | 70.0 | dash alphabet, circle-stroke alphabet, shard ring |
| flat editorial | 6 | 65.3 | the code-video frames carry it |
| signal & glitch | 1 | 60 | SILENCE |
| op & warp | 3 | 52.0 | Yep Okay is the calibration 45 |
| paper & ink | 6 | 51.5 | the 1873 newspapers and the line-printer map |
| colour bloom | 1 | 48 | the Radwar flyer |
| pixel craft | 12 | 43.7 | the demoscene logos (process route, see below) |

Groups inside type as matter: openFrameworks code-video frames 82.7 (3); other stills 67 (4); 1-bit animations 60.8 (4);
generative-design tool recordings 56 (4); generative-typography stills 53.4 (5); 1873 newspaper ASCII ads 49.4 (5).

These numbers agree with the anchors: Yep Okay (9601242) at 46 from its recipe; POSSESSED (32412052) at 40 from
letters-possessed; the vibes table's "now" for chrome & bevel is 45 and this slice's demoscene logos average 46.

## Top gaps (items x points)

1. **typeface-missing** (19 items, 77 points, content). The faces are a slab serif (the 1873 ads), a geometric sans from
   hairline to black with italics (3284908), a wide heavy extended italic (THANKS2000), hairline condensed capitals
   (POST - SPACE), a line-printer mono, rounded techno faces (Radwar) and the pixel fonts of the demoscene names.
   Smallest addition: a `fonts` key in documents that loads font files from the repo as web fonts (text.js already says
   web fonts work once loaded), plus a small open-licence pack: one slab, one geometric family with all weights, one
   extended, one hairline condensed, one printer mono and one CJK gothic. Today every type piece pays 3-8 points for this.
2. **mark-grid-from-mask** (8 items, 53 points, engine). One mark (a dash, a star outline, a dot, a small letter)
   repeated on a fixed grid, its presence, size or tone read from a layer: the dash alphabet, the star-sign specimen,
   the off-register dot letters, the ASCII ramp, the line-printer map, and the 1873 giant letters built of small
   letters. `asciiPass` exists in `lib/engine/text.js` but only in code pieces, with one luma ramp. Smallest addition:
   `sample: "@layer"` on shape `repeat: { grid }` (per-copy opacity, scale and choice of shape from the layer at the
   copy's centre), and asciiPass as a document post step with a character list per window.
3. **page-of-text** (5 items, 53 points, content). Whole newspaper pages: thousands of words to typeset or stand in.
   Smallest addition: an OCR-with-boxes tool (lines and their ink boxes, ready for glyphs systems), or a policy to crop
   such pages to their idea (the cross-column name, the KINZEY band).
4. **fluent-letterforms** (5 items, 49 points, content). Demoscene hands: gothic thorns, knotted middles, wildstyle,
   narrow script. A traced silhouette extrudes as one slab and loses the drawn over-and-under. Smallest addition: a
   capture for display letters like `hand.py` (skeleton and nib width per stroke from the picture into strokes, so
   letters-possessed's stroke route is fed from the reference), or a vectorizer (gap 7) to cut the silhouette into parts.
5. **painted-illustration** (3 items, 36 points, content). Tentacles, a cratered sponge, a realistic eye, painted
   clouds. No small addition; these cap their pieces.
6. **face-texture** (5 items, 33 points, engine). Maze, marble, granite, mottled pearl, pattern fills on letter faces.
   Smallest addition: text3d `face` / `side` textures (`pattern` from `<pattern>`, `noise: { scale, colors }` for marble
   and granite, or `"@layer"` mapped in face space), and glyphs `fill: { pattern }` for flat type.
7. **flat-vector-trace** (1 item scored, 25 points, tool). 36 Days of Type (3360125) is 26 flat isometric drawings; a
   tool that traces a flat frame into shape polygons with holes and polylines would make it near 85. It would also feed
   the segment capitals (3998069) and the chrome silhouettes, which today are thresholded ad hoc.
8. **ribbon-twist** (1 item, 25 points, engine). Known: Yep Okay's rows twist like ribbons; the noise warp swirls.
9. **fake-3d-extrusion** (4 items, 25 points, analysis/engine). Demoscene letters are drawn 3D: a real extrusion reads
   more regular. Smallest addition: an orthographic text3d camera, `inflate` (height from the mask's distance field, a
   pillow, for the swollen chrome of 32412054), and a note on measuring the drawn extrusion vector.
10. **Per-element formulas outside strokes** (glyph-line-formulas 3, per-glyph-3d-transform 2, per-glyph-font 1,
    per-shape-formulas 1: 7 items, 26 points, engine). Strokes have `each` and `per` with `i`, `n`, `line`, `letter`;
    glyphs, shapes and text3d do not. The 1873 ramps, hops and pillars, the POST - SPACE rows, SCOOPEX's tipped letters
    and the cursor-driven Os would each become one expression. Smallest addition: the same `each` / `per` formulas on
    glyphs (offset, rotate, scale, stretch, font, line repeat), shape and text3d (per-glyph transforms in one raymarch).

Next: env-airbrush-bands (3 items, 16), char-grid-transcription (2 items, 16), glyph-outline-points (2 items, 12),
mask-sweep-extrude (12), text-on-path (12), photo-content (12), layer-on-mesh (10).

## Five most ready to build first
1. **arena-3284909**, one period from every font: 100 ellipses and polygons on boxes.py boxes (now, 88, high).
2. **arena-3284907**, Os reshaped by cursor distance: 25 ellipse pairs, ten of them distinct (now, 82).
3. **arena-1515156**, R melting into a dot grid: a glyph distance layer smooth-unioned with a 32 px dot lattice in a
   ten-line shader, the R's path on keys (close, 78). It would make a good first type-as-matter recipe after Yep Okay.
4. **arena-3284908**, the alphabet in many fonts: 26 glyph systems on measured boxes, faces chosen by weight (close, 78).
5. **arena-32412198**, the shard ring: one faceted shard with `repeat` 7 and feathered shadow copies, a thin condensed
   name over a fading hairline (close, 76). The only demoscene logo that the process route reaches well.

## Not recreation material (or mostly not)
- **arena-1791860** and **arena-1791813**: whole 1873-74 newspaper pages; 85 % or more is small body text. Their idea
  (a name built of small type across columns) is reachable; the page is not. Crop or accept stand-in text texture (35-38).
- **arena-32412060** (every letter a different substance) and **arena-32412064** (a word plaque piped to a realistic
  eye): painted illustrations; the eye and the tentacle are content (30, 35).
- **arena-4083607** (Radwar flyer): the centre is a photograph of an eye; the overlays are data, the photo is not (48).
- **arena-3360125** (36 Days of Type): recreation material, but 26 separate drawings: a 30-minute build gets a few.
- The five embeds (10025454, 3284907, 3284908, 3284909, 7258632) are videos with one frame on file: the frame is
  recreation material, the motion is not measurable.

## The demoscene logos: a policy question
Twelve logos in this slice are 2 px pixel art with 16-31 colours. `pixelgrid.py` reads them exactly (16 colours) or
nearly (it median-cuts 29-31 colours to 16), and a `pixels` system would reproduce them at 90-100 as data, the way the
house sheet scored 1.000. That copies the picture rather than recreating a process, and the chrome calibration bot did
not do it. **Every chrome-logo score here assumes the process route** (a silhouette traced from the reference, text3d,
env stops, amiga at the reference's palette), which lands at 40-52. If build bots may transcribe, these twelve jump by
about 48 points each (to about 92) and the slice mean from 55 to about 70. The integrator should decide and say so in the manual.

## The manual and the brief: unclear, wrong or missing
1. **The brief's analyzer command writes into `collection/`.** In `tools/analyze.py` (lines 492-501) an `arena-<id>`
   target ignores `-o` and writes `collection/<dir>/trace.json`; `-o` is honoured only when the target is a file path.
   I passed the file path (`python tools/analyze.py collection/<dir>/original.gif -o research/feasibility/traces/...`).
   `git status` now shows two untracked traces in `collection/` (162609 and 1005854) that may come from other bots
   following the brief literally; worth checking.
2. **False staves on type.** Three of my five new traces report five-line staves (35, 24 and 13 "systems") that are rows
   of small or squashed type (2270682, 9601857, 9602196). The motion labels also mislead: 'pulse' for balls turning
   one after another (1310006), 'flicker' for a slideshow cut (3360125). The manual says letters are not measured but
   not that type triggers the staff detector.
3. **Glyphs options are undocumented.** `text.js` GLYPH_DEFAULTS has per-glyph overrides (`glyphs: [{ offset, rotate,
   scale, color, opacity }]`), `fill`, `outline`, `glow`, `palette`, `stretch`, `mode: 'bitmap'`, `softness`; the
   manual's document section names only box, grow, gamma, motion and output. Type-as-matter bots need the full list.
4. **asciiPass and glyphAtlas** are code-only and named once ("asciiPass in post"); the type-ascii family leans on them.
5. **Text or stripes along a path:** shape `output: "field"` (distance and arc length) plus a shader is the route, but
   the manual mentions it only for lace eyelets. Glyph motion `arc` is the only path for type.
6. **text3d** `bendAxis` covers y and z; a horizontal drum (x) is not described. No per-glyph transforms, no face
   textures, at most six props.
7. **Fonts:** no CJK face listed (the haiku in 9600294), no slab serif, no geometric family with weights. The note that
   Python cannot reach system fonts should add that thresholding the reference itself into a mask PNG next to the
   piece is fine (letters-possessed does it).
8. **pixelgrid.py** caps at 16 colours; demoscene logos have up to 31.

## How the run went
- Read the brief, the manual's loop, choosing, by-vibe and the Type, Shapes, Pixels, Strokes, Print and finishing
  sections, docs/vibes.md, and the recipes for my vibes.
- One shell command was refused by the guard (a PowerShell existence check over my 39 ids with a variable in the
  path). I did not retry it; I checked the files with Grep instead, as the brief prescribes, and validated the 39 JSON
  files and computed these numbers with one `node -e` over 39 literal paths.
- No GPU, no capture, no browser, no git writes. Nothing written outside my items, traces and this report.

## Per reference

| id | what | verdict | score | level | blocker |
|---|---|---|---|---|---|
| 10025454 | alphabet of one slanted dash | close | 72 | inline | mark grid from a mask |
| 1092219 | line-printer map in . 0 X # | close | 62 | foundation | transcribing the grid |
| 11579709 | star-sign words in star pixels | close | 72 | foundation | 350 star positions |
| 1310006 | letters wrapped on turning balls | close | 60 | inline | letters on spheres in WGSL |
| 1515156 | R melting into a dot grid | close | 78 | inline | none (smin shader) |
| 1791813 | 1873 ad page, names across rules | partly | 38 | foundation | a page of text |
| 1791820 | five LOESER columns | partly | 48 | foundation | surrounding text |
| 1791822 | three columns, three repeat rules | close | 70 | foundation | none (slab face) |
| 1791823 | word pillars and ramps | partly | 56 | foundation | authoring volume |
| 1791860 | KINZEY outsizes the masthead | partly | 35 | foundation | a page of text |
| 2270682 | THANKS2000 rows on a drum | close | 65 | inline | none (drum + fill shader) |
| 3284907 | Os reshaped by cursor | now | 82 | foundation | none |
| 3284908 | alphabet in many fonts | close | 78 | foundation | stand-in faces |
| 3284909 | one period from every font | now | 88 | foundation | none |
| 3360125 | 36 Days of Type, isometric | partly | 40 | foundation | 26 drawings |
| 3998058 | off-register dot letters, photo | partly | 50 | inline | marks from a mask, perspective |
| 3998059 | string-art capitals | close | 60 | inline | outline points from code |
| 3998069 | capitals swept into wedges | partly | 45 | foundation | mask sweep |
| 3998071 | capitals torn into dot sheets | partly | 50 | inline | unseen source images |
| 3998075 | alphabet of growing-circle strokes | close | 62 | inline | none |
| 7258632 | one ramp, nine character sets | close | 62 | foundation | characters guessed |
| 9600294 | type ribbons drawn with a mouse | partly | 58 | inline | text on a path |
| 9601242 | Yep Okay (calibration) | partly | 46 | recipe | ribbon twist |
| 9601857 | POST - SPACE moire lens | close | 60 | inline | tiny-text moire |
| 9602196 | SILENCE tearing | close | 60 | foundation | blocky tear character |
| 32412050 | rebels on a cog | partly | 45 | foundation | hand shading, maze |
| 32412051 | SCOOPEX tipped blocks | partly | 52 | foundation | seven tipped extrusions |
| 32412052 | Possessed (calibration) | partly | 40 | recipe | fluent letterforms |
| 32412053 | script seal | partly | 50 | foundation | traced emblem |
| 32412054 | chrome fraying into pixels | partly | 45 | foundation | swollen hand form |
| 32412060 | every letter a substance | not-yet | 30 | inline | painted illustrations |
| 32412062 | control, wrung middle | partly | 45 | inline | the drawn knot |
| 32412064 | desire plaque and eye | partly | 35 | inline | the drawn eye |
| 32412070 | DROP ZONE two materials | partly | 40 | inline | painted textures |
| 32412096 | DANE on a checkerboard | partly | 52 | inline | board textures |
| 32412129 | wildstyle puzzle | partly | 48 | foundation | wildstyle depth |
| 32412166 | word tower into sky | partly | 42 | inline | painted sky, marble |
| 32412198 | shard ring | close | 76 | foundation | none |
| 4083607 | Radwar flyer | partly | 48 | foundation | the eye photograph |
