# Writing a statement

The reader is a designer bot that will never see the image. It needs the things in it and the move that makes it
work, not how the picture made you feel. Look at the piece first (for a gif, the strip: four frames through the
loop, left to right), then write `idea.json` next to it. Never write from the title alone.

## Rules
1. **Nouns first.** Name the exact thing: "a cassette inlay", "Mickey Mouse", "a Basho haiku", "a Swiss railway
   clock", "a TV test card". Not "an iconic character" or "a vintage object".
2. **Adjectives only for visual facts:** colour, count, size, material, direction, position, weight (thin, black,
   three, chrome, left, bold capitals). Never for value or mood.
3. **`see` starts with the medium and a colon:** "Scan of a printed score:", "Code animation:", "Demoscene pixel
   logo:", "Photocopy:", "3D render:", "Screen recording of a drawing tool:". Then what is there, where, how many.
4. **Quote visible words** exactly when they matter ("THIS & THEN", "Leming").
5. **Say what makes it this image,** not everything in it. Leave out a white background unless it matters.
6. **`move` is a mechanism:** "every note is tied to one point by a straight line, so the score becomes a fan".
   If the move is craft or restraint, say that plainly ("two colours, every pixel placed by hand").
7. **`steal` starts with a verb, names no trade and never names this image's subject.** Write it for any brief:
   "a product", "a headline", "a shop name", "a price list", "a logo", "a list of items". The brief supplies the
   subject later; a steal written for one trade makes the whole index favour that trade. It is the line a designer
   acts on.
8. **No guessing intent or feelings.** No "the artist", no "the viewer", no "evokes". If you are unsure what a
   thing is, describe its shape instead of naming it wrongly.
9. **Short beats full.** The limits are ceilings: name 6 words, see 50, move 28, steal 28, refuses 10, motion 15,
   palette 12; nouns 3 to 10.
10. **Pick move types honestly:** the one to three that carry the piece, not every one that touches it. The list
    and definitions are in `README.md`.
11. **Pieces in one batch look alike.** Find what this one does that its neighbours do not, and put that in `move`.

`node tools/ideas.mjs lint` rejects words such as stunning, beautiful, vibrant, ethereal, dreamy, intricate,
dynamic, elegant, unique, iconic, surreal, abstract, organic, geometric, minimal, evokes, sense of, interplay,
juxtaposition, viewer, artist, captures, essence and very. The full list is `BANNED` in `tools/ideas.mjs`.

## The vibes, by what the eye sees
| vibe | what the eye sees |
|---|---|
| noir line | thin bright lines on black; radial, concentric, wireframe; sparse |
| paper & ink | black ink on cream or white paper; uneven line, bleed, handwriting, notation, scans |
| toner & grit | photocopy; high contrast, clumped toner, streaks, collage seams, misregistration |
| 1-bit & stipple | two tones only; dither, hatching, stipple, halftone, a visible pixel grid |
| pixel craft | hand-placed pixels; sprites, portraits and game scenes on a grid |
| signal & glitch | scanlines, tearing, chroma bleed, pixel sorting, test cards, thermal palettes |
| dust & smoke | grains, sand, smoke, point clouds, bursts; usually a dark ground |
| colour bloom | smooth gradients, blurred colour, marbling, liquid sheen, rainbow light |
| chrome & bevel | metal letters, bevels, reflections, airbrush, checkered planes |
| flat editorial | solid colours, hard edges, white space, grids, posters, kinetic type |
| op & warp | repeated bands and stripes, moiré, warped grids, mazes, sliced tubes |
| type as matter | letters built from dots, smoke or particles; warped, kinetic or ASCII type |
| scan & relief | light on light, lace, relief under raking light, faint texture |

The full definitions are in `docs/vibes.md`.

## Before and after
| | slop | statement |
|---|---|---|
| see | A mesmerizing, vibrant explosion of colour and light. | Code animation: about 2,000 cyan and magenta dots on black burst from the centre and fall back in a two-second loop. |
| move | The piece explores the interplay between order and chaos through intricate lines. | One hidden force tilts identical slats in a fixed grid, so wind is read from rotation alone. |
| steal | Use this style for a modern brand. | Show a product only as stacked contour rings and let the spacing carry its volume. |

## Examples
```json
{
  "id": "arena-195587",
  "name": "Every note tied to one pin",
  "see": "Scan of a printed score page: four blocks of percussion staves under the title \"IMAGINARY LANDSCAPE NO. 3\" and John Cage's signature; hundreds of straight black hairlines run from one point beside the title to note heads in every block.",
  "move": "Every note is tied by a straight line to one point, so the score turns into a fan of strings that shows a single source.",
  "moves": ["notation", "wrong-use"],
  "steal": "Draw straight hairlines from one anchor point to every item on a page, so a list or a menu becomes a fan that names its source.",
  "refuses": "no colour, no curves, no shading",
  "motion": "still",
  "vibe": ["paper & ink"],
  "palette": "white paper, black ink",
  "nouns": ["score", "staves", "note heads", "hairlines", "fan", "anchor point", "signature"]
}
```
```json
{
  "id": "arena-35125526",
  "name": "Mouse with a slinky body",
  "see": "Vector illustration: a winking Mickey Mouse head on a tube built from hundreds of stacked offset outlines, like a slinky, looping into a cursive knot in front of a black square and a flat black mouse-ear silhouette.",
  "move": "The character's path is drawn as hundreds of stacked copies of one outline, so its motion becomes its body, against a flat shadow that does not match.",
  "moves": ["time-trace", "repeat-shift", "frame-break"],
  "steal": "Give a mascot a body made of its own outline repeated along a looping path, and pin a flat silhouette behind it.",
  "refuses": "no grey, no colour, no texture",
  "motion": "still",
  "vibe": ["op & warp", "flat editorial"],
  "palette": "white ground, black fills, white outlines",
  "nouns": ["Mickey Mouse", "slinky", "tube", "outlines", "knot", "silhouette", "black square"]
}
```
```json
{
  "id": "arena-9600294",
  "name": "Type ribbons drawn with a mouse",
  "see": "Screen recording of a drawing tool: on a grey ground a cursor drags looping ribbons that carry \"THIS & THEN\" in black capitals, a black band with a Basho haiku in Japanese, a striped racetrack band and cyan-to-red gradient tapes; five colour swatches sit top left.",
  "move": "Text is a brush: the mouse path becomes a ribbon and the words flow along it, so writing a sentence and drawing a road are one gesture.",
  "moves": ["type-object", "time-trace"],
  "steal": "Let visitors drag a ribbon across the page that carries a headline along its path, then switch the ribbon fill between words, stripes and gradients.",
  "refuses": "no straight baselines, no shadows, no texture",
  "motion": "ribbons are drawn stroke by stroke, then the page clears and starts again",
  "vibe": ["type as matter", "flat editorial"],
  "palette": "grey ground, black, white, cyan, navy, red",
  "nouns": ["ribbons", "tape", "capitals", "haiku", "racetrack stripes", "gradient", "cursor", "swatches"]
}
```

## The file
Write `idea.json` in the piece's folder (the brief gives the path) with exactly these fields, plus
`"by"` (your model id) and `"written"` (the date, YYYY-MM-DD). Then run `node tools/ideas.mjs lint --batch N` from
the project folder and fix every line it prints.
