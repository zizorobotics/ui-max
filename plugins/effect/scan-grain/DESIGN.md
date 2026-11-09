# effect/scan-grain

## What it makes
The grain a colour picture picks up when it is printed and scanned back, or filmed off a screen by a sensor: a dense,
fine speckle of light and dark over smooth colour, mostly the same for all three channels (it reads as grey speckle on
any hue, never as coloured salt), strongest in the midtones, a fresh throw on every frame. Built for arena-4000934
(Matías Elichabehere, "Rhum": a blurred music clip printed frame by frame and scanned back), measured off its 29 frames:
grain sigma about 8/255 per channel, channel correlation 0.7, sigma 4.4 in the darks, 7.7 in the midtones, 6.2 in the
lights, neighbours correlated 0.4 (lag 2: 0), uncorrelated from frame to frame, and slightly stronger within 2 x 2
blocks than across them.

## The process
A scanner (or a camera's sensor) reads every pixel with noise: photon and read noise that is one value for the
pixel's brightness plus a smaller share per colour channel, largest where the signal is mid-grey and the sensor least
certain, and recorded in the encoded (display) values the file stores, so a deep blue channel speckles as much as a
bright red one. The optics and the sensor's own filter spread each reading a little into its neighbours (a 3 x 3
response, `soft`), and a scan made at twice the size and halved keeps part of its noise on 2 x 2 blocks (`block`). Each
frame is a new scan, so the noise is re-thrown every frame (`animate`).

A print adds its own unevenness before the scan: ink laid in part (a halftone or a dye's take-up) is grainy, a solid
ink and bare paper are smooth. Measured on the reference's regions, the grain follows that and not the brightness:
mono sigma 5.4 in the solid red and 4.1 in the navy, 8.9 in the half-laid green, 7.2 in the violet, 6.4 in the pink.
`coverage` 1 weighs the grain by 4 v (1 - v) averaged over the channels' display values (spread 1.25 between those
regions after the weight, against 1.55 for a luma weight); 0 keeps a sensor's luma weight 4 L (1 - L).

Per pixel: four Gaussian numbers per pixel and frame (one shared, three per channel) from an integer hash, smoothed by
the 3 x 3 kernel [w, 1 - 2w, w] in x and y and renormalised to unit sigma, mixed with a per-block throw, then
`amount x max(dark, weight) x (mono x shared + sqrt(1 - mono^2) x own)` added to the display value (sRGB of the
linear input), clamped and turned back to linear.

## Library search (what exists, why it is not enough)
- `search "blurred colour field drifting masses print grain speckle"`: patterns/grain (a 1-bit white-noise screen: a
  threshold, not an amount over colour), passes/toner (one ink's tone curve: monochrome toner), passes/silver, passes/blur.
- `search "video printed and scanned toner speckle re-rolled every frame"`: passes/toner, passes/copyGeneration (a
  thresholded copier screen), templates for paper scans (cafe-wall-figure, fan-score, line-printer-map): none adds grain
  over a colour field.
- `search "sensor noise per pixel display space grain amount"` and `search "scan grain display values mono midtone
  re-rolled every frame"`: passes/display (its dither is a fraction of a level against banding), patterns/grain,
  passes/errorDiffuse (random screens quantise), plugins/effect/dye-grain (toner-grit-1's: each ink's DENSITY times a
  clumpy take-up before paper's Beer-Lambert inks: a multiplicative grain on inks, not an additive grain on light; on a
  field drawn as light it would need the colours re-solved as inks).
- `passes/silver` is the near miss and was tried first (round 1 of the reference: overall 0.849, detail 0.64): its
  crystals develop in LINEAR light, so a dark channel (navy's red, red's green) jumps by a whole crystal (1/6 linear =
  113/255 on screen) while the bright channel barely moves: sparse coloured salt on saturated colour, where the scan
  has dense grey speckle. The same field with this grain inline: 0.912, detail 0.91, scale 0.99, motion 0.98.
The next lane reference (arena-29855773, a blurred loop with "fine pixel grain over all") needs the same step.

## Cost
One full-screen pass: one texture load, 20 integer hashes (pcg3d) and 10 Box-Muller pairs per pixel, no loops, no
extra textures. About 0.006 ms at 480 x 270 on this machine.

## Refuses
It does not tint the grain by the colour under it (that is `silver`'s film look), does not threshold or quantise
(`errorDiffuse`, `dither`), does not make clumps or fibres (paper's fibre, `dye-grain`'s clumps), does not move the
picture, and does not blur it (the softening is the grain's own; put `blur` before it for a defocused source). It works
on the sRGB of the linear input, so it belongs last, before `display: { flat: true }`: a tone map after it bends the
grain with the colour.
