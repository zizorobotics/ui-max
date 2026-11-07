# rule/sway

The worked example every plugin folder follows. A design note is written before the code and answers five things.

## What it makes
Dust, grains or strands that nod together: the whole cloud leans one way then the other, and the lean travels up the
cloud like wind through reeds (the top lags the bottom). Built for lit dust masses whose reference breathes as one body.

## The process
A travelling wave of force. Each particle is pushed along `dir` by `sin(phase)`, where the phase is time × `rate` plus its
position along `along` × `wavelength`. With drag the velocity follows the force, so the cloud bends; `springHome` brings each
grain back and the sway becomes a standing oscillation about the birth place.

## Library search (what exists, why it is not enough)
`node tools/library.mjs search "sway wave oscillate side push"`: `wind` pushes one way with gusts (no return swing);
`turbulence` and `jitter` are random, not coherent; `noiseDisplace` moves positions, not velocities, and has no phase along
an axis; `orbit` circles. None gives a coherent back-and-forth that travels along the cloud. The nearest template,
`smoke-fibres`, uses `curl` + `drag`; this rule adds the body's lean on top of it.

## Cost
One sin and one dot per particle per frame; no neighbour loop, no textures. Negligible against the draw.

## Refuses
No randomness of its own (pair it with `jitter` for that); no per-particle phase other than position; no 2D-only shortcut.
