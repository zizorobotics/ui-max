# reaction: a pattern that drips, and how to show one at all (colour-bloom-1, 2026-11-09)

- A document steps `reaction` and `automaton` systems, but nothing shows their texture: a field reaches particles as a
  resource, never a `shader` system as "@name" (document.js `ref` knows layers, hdr, z and images only). To SEE a
  reaction-diffusion pattern, write a code piece (`sketches/chroma-field/9602191-drip-lobes/sketch.js` is one).
- Gray-Scott with a flow (the researcher's gap `rd-advect`: a pattern that drips or streams) needs no new engine code:
  write it as an `automaton` custom rule. The rule gets the cell and its 8 neighbours (n[0] is the cell ABOVE on
  screen), so `mix(next, n[0], drip)` after the Gray-Scott update pulls the pattern down `drip` cells a step; module
  constants carry feed, rate, dA, dB, and `U.gen` (the generation) is readable inside the rule for a feed that breathes
  over time. The state is rgba16float; r = A, g = B.
- Seed sparse: A 0.5 and B 0.25 in small blocks over ~8-10 % of the grid. A dense seed (B = 1 over half the cells) uses A
  up everywhere at once and the whole field dies in a few steps.
- Captures start at frame 0 with no warm-up, and a pattern needs thousands of steps: grow it in `setup` on the CPU with
  the same rule (same 3 x 3 Laplacian: edges 0.2, corners 0.05, wrap) and hand it over with `seed: { data }` (4 floats a
  texel). 3000 steps at 120 x 120 take about a second.
- Regimes with a drip of 0.06-0.08 (120 x 120, shown x6): (0.039, 0.058) a pink majority with blue holes pulled into
  vertical drips (kept); (0.029, 0.057) rounded worms, half and half; (0.034-0.035, 0.059-0.0618) lobes with long drip
  tails, or vertical stripes; (0.0545, 0.062), (0.078, 0.061) and (0.037, 0.0585) died with the drip. A feed varied
  slowly over the field (+/- 0.0025) breaks the lattice the holes settle into; +/- 0.004-0.005 empties whole regions.
- The drip moves the whole pattern down; a reference that re-forms in place (no vertical shift between frames) wants
  the drip in the grown past and only a weak one (0.03) during the clip.
