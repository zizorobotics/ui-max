// arena-50121193 (noir-line-2): writes piece.json from measure.json (python measure.py first).
//   node sketches/score-diagram/50121193-bell-curves/make.mjs
// The plate: five bells on one baseline about one axis, in one #dcdcdc pen laid with srgb coverage (a vector export), and
// a four-line caption. Every curve is the reference's own (fitted as a free-exponent bell, p ~ 1.9, plus its measured
// residual, traced rms <= 0.35 px); the caption is Arial on the reference's ink boxes, one glyphs system per word, a word
// split round its descenders (y, g, the commas) so each fragment fits its own box, the date digit by digit (after disc-bites).
import { readFileSync, writeFileSync } from 'node:fs';
import { captionSystems } from '../../../recipes/score-diagram/bell-plate/caption.mjs';

const here = new URL('.', import.meta.url);
const M = JSON.parse(readFileSync(new URL('measure.json', here), 'utf8'));
// python recipes/score-diagram/bell-plate/caption.py arena-50121193 300 790 900 960 sketches/score-diagram/50121193-bell-curves/caption.json --light
const CAP = JSON.parse(readFileSync(new URL('caption.json', here), 'utf8'));
const INK = '#dcdcdc';
// grow -0.12: Arial fitted to these boxes has 3.04 px stems where the plate's face has 2.54 (an i measured in both), but
// thinning them all the way (-0.25) leaves the caption 12 % short of the plate's ink; -0.12 matches the ink
const P = { curve: 2.15, base: 2.12, axis: 2.0, font: '400 28px Arial', grow: -0.12 };

// the caption's words, each split into the fragments measure.py found (descenders alone)
const TEXT = [
  [['“The'], ['D', 'y', 'namics'], ['of'], ['Particles'], ['and'], ['of'], ['Ri', 'g', 'id', ',']],
  [['Elastic', ','], ['and'], ['Fluid'], ['Bodies”']],
  [['Arthur'], ['Gordon'], ['Webster']],
  [{ marks: '1904' }],                       // the date digit by digit: Arial's tabular 1 sits wide in its cell
];

const pen = { color: INK, gamma: 'srgb', blend: 'max', cap: 'butt', join: 'round' };
const B = M.baseline, A = M.axis;
const systems = {
  curves: { type: 'strokes', paths: M.paths.map((points) => ({ points })), width: P.curve, ...pen },
  baseline: { type: 'strokes', paths: [{ points: [[B.x0, B.y], [B.x1, B.y]] }], width: P.base, ...pen },
  axis: { type: 'strokes', paths: [{ points: [[A.x, 275.43], [A.x, B.y + P.base / 2]] }], width: P.axis, ...pen },
};
Object.assign(systems, captionSystems(CAP, TEXT, { font: P.font, color: INK, grow: P.grow }));

const doc = {
  name: '50121193-bell-curves', width: 1200, height: 1200, fps: 30, loop: 1, seed: 50121193, background: '#000000',
  ref: 'arena-50121193', by: 'noir-line-2', derivedFrom: 'disc-bites',
  label: "a plate's caption set straight from its ink marks (words and descender fragments, caption.py/.mjs); five bells traced, not Gaussians",
  source: ['reference: the five curves fitted and traced off the plate (measure.py: column-cut centres, free-exponent bells, the residual pooled about the axis); the axis, baseline and line ends measured; the caption ink boxes from boxes.py'],
  note: 'Process: one vector pen (#dcdcdc, butt caps, srgb coverage) draws five bells of one family on a shared baseline about an axis; the caption is set per word on its ink boxes. Refuses: grain, glow, tremor, any blur.',
  systems,
  display: { flat: true },
};
writeFileSync(new URL('piece.json', here), JSON.stringify(doc, null, 1) + '\n');
console.log('piece.json:', Object.keys(systems).length, 'systems,', M.paths.reduce((s, p) => s + p.length, 0), 'curve points');
