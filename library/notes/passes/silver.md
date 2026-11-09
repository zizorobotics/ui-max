# silver: over a saturated colour field it throws coloured salt, not a scan's grain (colour-bloom-1, 2026-11-09)

`silver` develops its crystals in LINEAR light, per channel against shared thresholds (`mono: 1`). On a grey that is
film grain. On a saturated colour the dark channels are near 0 linear (navy's red 0.002, red's green 0.046), where one
crystal is a whole step of 1 / crystals (1/6 linear = 113 / 255 on screen): the dark channels jump in sparse big
steps while the bright channel barely moves, so the picture gets scattered pale or coloured specks, strongest where the
colour is purest. With `amount` low enough to hide them, the grain is gone from the bright channel.

A print or scan reads noise in DISPLAY values, about equal on every channel, mostly shared (grey speckle on any hue):
arena-4000934 measured 8 / 255 per channel, channel correlation 0.7. silver at amount 0.3 scored 0.849 (detail 0.64);
`effect/scan-grain` (display values, a mono share, a weight by luma or by how half-laid each channel is) scored 0.916
on the same field. Keep silver for film over light and grey; for a printed, scanned or filmed-off-screen colour field,
reach for `effect/scan-grain`.
