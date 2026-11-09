# telescope-copy: swap the stand-in, then retune the curve (toner-grit-1, 2026-11-09)

- **Its copier settings belong to its stand-in.** `exposure 0.38, contrast 1.6` turn Warhol's white face on black into
  a readable copy; with any other photo they print almost solid. After a swap start at `exposure 1, contrast 0.85-1.0`
  and look: the reference's right page is mostly speckled mid-tones, not solids.
- **Choose the stand-in by its masses, not by its subject.** Region was 0 because the stand-in's dark and light masses
  sit where the spread has the opposite. `sketches/xerox-print/1868947-telescope-spread/measure/standin.py` searches
  crops (scale, position, mirror) of other references for the highest correlation of blurred darkness with a box of the
  reference; the right page from Bearden's The Street (arena-1371812, crop [0.273, 0, 0.454, 0.4], flip x) took region
  0 -> 0.34 and overall 0.648 -> 0.75 in one round. For the small insets a measured crop scored higher but read as a
  blurry patch: there the eye wants a face, keep the recipe's crops.
- **The texture of arena-1868947's right page**: `cell 2.5, soften [0.7, 1.8], streaks 0.3, grain 0.08` (finer than
  the recipe's 4.5 blocks, which read as squares at 1:1). `generations 2` gives the right rounded, vertically chained
  flecks but merges too many mid-tones into solids (detail 0.62); `uneven 0.2` washes the single ink out.
- The zine's own photographs show real people: never use them, not even blurred into masses.
