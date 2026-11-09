# four-elements, four-elements-written: the print's face is installed (paper-ink-2, 2026-11-09)

Both templates stand in for the labels' bold old-style type (Times Bold, or letters written with serifs and a nib). The
face itself is on this machine: **Bookman Old Style, regular (400)**, the descendant of the Victorian Old Style Antique that
such book blocks were set in. Set each label as a `glyphs` system on four-elements-written's measured, unturned box with
`rotate: 45` and `grow: 0.1`: `recipes/score-diagram/four-elements-bookman.json` (0.944, region 0.882, by eye 90).
- Bookman **Bold** (700) is far too heavy for this print (0.881); regular at grow 0.25 already darkens the label cells
  (region 0.856).
- Both templates' 2.3 px pen prints at about 3.3 px through `paper` (bleed 0.1, level 0.32); the scan's rules are 2.5-2.8
  px. A 1.85 px pen matches (strokes 0.978). Read a line's cross-section on the scan and on your render before trusting a pen.
- A 0.25 blur after paper makes the edges too soft (hardness 0.57 against the scan's 0.74): 0.889. Leave it crisp.
- For any other old-style labelled book diagram (a 19th-century line block), try Bookman Old Style regular on measured
  boxes before writing the letters.
