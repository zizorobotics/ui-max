# toner-mailer: its layout is off, and the letter's hand exists (toner-grit-2, 2026-11-09)

- **The layout, measured on arena-4083612 (1755 x 2418)**: the face block is x 0-888, y 0-522; the logo box x 885-1755,
  y 0-393 (black border ~6 px, rounded bottom corners ~26); the discs fill y 393-751 right of the face and y 522-751 below
  it; the letter window runs **y 755-1606** between 4 px rules at 752 and 1607 (the template ends it at 1292); discs again
  y 1611-1692, then the left column x 0-750 and the ear block x 754-1755 from y 1695 down, a ~3 px border on its left and
  top. The side credit 'DESIGN BY CHOM' sits in a box x 1705-1753, y 1338-1606.
- **The letter can be written word for word**: `hands/chromance-letter.json` was captured from this picture and its
  `from.lines[].words` hold every word's box and baseline. One strokes `text` item per word (`box`, `boxFit: "width"`,
  `at: [x0, baseline]`, `size`: the line's `cap`, `slant`: the line's, `pick: "typical"`), pen 4.4 px, through `paper`
  (ink on white): the method of taste-rings-hands. `measure/build.mjs` in sketches/zine-flyer/4083612-chromance-letter
  writes them.
- **Re-copying a copy's own photographs** (allowed by the reference policy for pictures without people): blur the scan's
  toner out (sigma 2 px) and print it again with collage `tone`. A blurred toner field holds its coverage as grey; at
  `level 0.5, speckle 0.5` the toner prints only about two thirds of it. `speckle 0.8-0.9` (the noise dithers),
  `level 0.32`, `contrast 1.2`, `grain 2` keep the bands' grey within 0.02 (arena-4083612: 0.70 -> 0.90).
- A dark close-up from a light stand-in: `exposure 0.28, contrast 1.4, level 0.26` turns a pale face crop into the
  reference's dark grey and keeps its creases.
