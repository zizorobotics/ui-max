// rule/sway: the worked example of a plugin. One rule, as rules.js defines them: a phase, a doc, defaults, WGSL that writes
// p.vel and reads its numbers as R.name. The push is a travelling wave: phase = time × rate + (position · along) × wavelength,
// so a tall cloud bends like reeds instead of shifting as one block (wavelength 0 gives the block).
export default {
  name: 'rule/sway',
  rules: {
    sway: {
      phase: 'update',
      doc: 'a side-to-side push that travels as a wave along the cloud (reeds, kelp, a curtain breathing); dir is the push, along the axis the wave runs on',
      params: { dir: [1, 0, 0], along: [0, 1, 0], strength: 1, rate: 0.5, wavelength: 2 },
      wgsl: `let $ph = F.time * R.rate * TAU + dot(p.pos, R.along) * R.wavelength;
    p.vel += normalize(R.dir) * sin($ph) * R.strength * dt;`,
    },
  },
};
