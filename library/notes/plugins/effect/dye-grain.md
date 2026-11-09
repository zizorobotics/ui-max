# effect/dye-grain: set the grain from the print, not the default (toner-grit-2, 2026-11-09)

- **The default `grain: 1` is for a grainy print** (arena-5328999's ground). Take-up has mean 1 in *density*, but
  Beer-Lambert turns density into transmittance through an exponential, so a wide take-up lightens a dense field on
  average (mean of t^(d g) is above t^d) as well as graining it. On arena-5329014, whose own grain is small (the trace's
  grain amplitude 0.0085, 2 px), `grain 1` printed the magenta field visibly lighter and 3x too grainy (0.837);
  `grain 0.2, cell 1.0, clump 2.4` with a final `blur 0.3` matched (0.955: grain 0.84, detail 0.89, scale 0.95).
  `grain 0.4` at cell 1 is already twice the reference's grain (0.924). Read the trace's grain amplitude first: under
  ~0.01 start at 0.2.
- **Plates denser than 1**: a plate PNG holds 0..1. When the solved fields reach 1.1-1.5, store density / 1.5 and set
  `paper`'s `density: [1.5, 1.5, 1.5]`; `solid` then evens out from 0.55 of the stored value (about 0.8 real density).
