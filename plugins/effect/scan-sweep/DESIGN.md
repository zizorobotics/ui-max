# effect/scan-sweep

## What it makes
A photocopy of an original that was slid on the glass while the copier scanned it: the picture repeats in steps across
the sheet, each step a clean copy of the original at another place, joined by ghosted and smeared bands where it moved,
and the copier's lid (a flat grey) wherever the original was not. Built for arena-25926722 (Bruno Munari, xerografia
originale, 1968: an aerial photograph of Manhattan slid in steps, "spostamenti di foto"), the verdict's `scan-sweep` gap.

## The process
A scanning copier exposes the drum through a light bar that runs across the glass; each strip of the copy is lit while
the bar passes over it. If the original is held still, then pushed, then held again while the bar runs, each strip shows
the original where it lay at that moment: a list of held steps (where the bar was, and the original's top-left corner
there) joined by slides (the original moving while the bar crosses `slide` px). The bar has a width (`bar` px): a strip
is lit for as long as the bar covers it, so where the original moved meanwhile the strip receives the average of
everything that passed over it, which is the ghost and the white smear. Outside the original's own outline (a rectangle
`size` px with rounded corners `corner`) the drum sees the lid. The output is the exposure (the light the drum got,
linear); the toner comes after it in the chain (`toner`, `threshold`, `copyGeneration` or an inline curve), as on the
machine.

## Library search (what exists, why it is not enough)
- `node tools/library.mjs search "photograph slid on the copier glass during exposure, stepped repeats, high-key toner"`:
  passes/toner, passes/copyGeneration, templates/toner-mailer, templates/thread-on-copy, templates/telescope-copy,
  templates/lace-relief: all copy a still original; none moves it during the exposure.
- `node tools/library.mjs search "weighted mean of shifted copies, smear between steps, drum threshold"`: passes/threshold,
  templates/noise-smear (drag mean: a smear along a direction, not a resample of the original at stepped places),
  passes/copyGeneration: none places the original at another offset per strip.
- `node tools/library.mjs search "aerial city towers window grid skyscrapers stand-in"`: templates/window-trails (copies
  of a window at fixed places, as data, no exposure), templates/tower-screen, generators/grid: content, not the sweep.
- The `image` system places a layer at one offset; a stack of image systems with `lighten` gives every copy everywhere,
  not one copy per strip with the bar's average between them (the verdict's first idea, which would print a tower only
  where every copy is dark).

## Cost
Per pixel: `samples` (default 16) taps of the source, each after a small loop over at most 8 steps to find the
original's offset at that bar position (a smoothstep per step). One pass, no extra textures; 1900 x 1297 runs in well
under a millisecond on this GPU.

## Refuses
It does not print: no toner, no threshold, no grain (the chain's next step does). It moves the original along one axis
of the scan only (`axis` x or y), with one offset per bar position (no rotation of the original, no perspective). Steps
are at most 8; more steps are a different piece (a continuous drag is a pass of its own).
