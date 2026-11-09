// arena-28239883 (noir-line-2): writes piece.json from measure.json and caption.json.
//   python sketches/score-diagram/28239883-two-pins/measure.py
//   python recipes/score-diagram/bell-plate/caption.py arena-28239883 300 960 900 1110 sketches/score-diagram/28239883-two-pins/caption.json --light
//   node sketches/score-diagram/28239883-two-pins/make.mjs
// The plate (J.J. Thomson, 1897): two pins on a dashed axis; solid circles through both pins (two big ones, the one on
// their diameter, two lens arcs, the chord) in a 2.67 px pen; dashed circles round each pin (four a side, the outer one
// cut by the plate's frame at x 185 / 1015) and dashed axes in thinner pens. Every dashed line keeps the vector tool's
// "align dashes to corners": a circle holds a whole number of periods per quarter with a dash centred on each quarter
// point (the period stretches per circle: 16.52, 16.01, 15.66, 16.17 px), an axis starts and ends on a whole dash.
import { readFileSync, writeFileSync } from 'node:fs';
import { captionSystems } from '../../../recipes/score-diagram/bell-plate/caption.mjs';

const here = new URL('.', import.meta.url);
const M = JSON.parse(readFileSync(new URL('measure.json', here), 'utf8'));
const CAP = JSON.parse(readFileSync(new URL('caption.json', here), 'utf8'));
const INK = '#dcdcdc';
const P = { solid: 2.67, dashed: 2.17, axis: 2.0, frame: [185, 1015], font: '400 28px Arial', grow: -0.12 };
const D2R = Math.PI / 180;
const r3 = (v) => Math.round(v * 1000) / 1000;
const arc = ([cx, cy], r, a0, a1, step = 0.2) => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step)), pts = [];
  for (let i = 0; i <= n; i++) { const t = (a0 + ((a1 - a0) * i) / n) * D2R; pts.push([r3(cx + r * Math.cos(t)), r3(cy + r * Math.sin(t))]); }
  return pts;
};
const angleOf = ([cx, cy], [x, y]) => Math.atan2(y - cy, x - cx) / D2R;
const mod = (a, m) => ((a % m) + m) % m;

const [A, B] = M.pins, S = M.solid;
const pen = { color: INK, gamma: 'srgb', blend: 'max', cap: 'butt', join: 'round' };
// the solid family: three whole circles, the two lens arcs from pin to pin, the chord
const lensTop = [angleOf(S.lens_top.c, A), angleOf(S.lens_top.c, B)];
const lensBot = [angleOf(S.lens_bottom.c, B), angleOf(S.lens_bottom.c, A)];
const systems = {
  solid: { type: 'strokes', width: P.solid, ...pen, paths: [
    { points: arc(S.big_top.c, S.big_top.r, 0, 360).slice(0, -1), closed: true },
    { points: arc(S.big_bottom.c, S.big_bottom.r, 0, 360).slice(0, -1), closed: true },
    { points: arc(S.diameter.c, S.diameter.r, 0, 360).slice(0, -1), closed: true },
    { points: arc(S.lens_top.c, S.lens_top.r, mod(lensTop[0], 360), mod(lensTop[1], 360), 0.05) },
    { points: arc(S.lens_bottom.c, S.lens_bottom.r, mod(lensBot[0], 360), mod(lensBot[1], 360), 0.05) },
    { points: [A, B] },
  ] },
};
// the dashed circles: a whole number of periods per quarter, a dash centred on each quarter point
for (const [key, d] of Object.entries(M.dashed)) {
  const C = 2 * Math.PI * d.r, nq = Math.round(C / 4 / d.period), per = C / 4 / nq, dash = per * (d.dash / d.period);
  let points, closed = false, offset;
  if (key[1] !== '4') {
    points = arc(d.c, d.r, 0, 360).slice(0, -1); closed = true;
    offset = dash / 2;                                       // the path starts at 0 degrees, in the middle of a dash
  } else {
    const fx = key[0] === 'L' ? P.frame[0] : P.frame[1];
    const tf = Math.acos((fx - d.c[0]) / d.r) / D2R;         // the frame's crossing, degrees from +x
    const [a0, a1] = key[0] === 'L' ? [-tf, tf] : [tf, 360 - tf];
    points = arc(d.c, d.r, a0, a1, 0.1);
    const sc = ((key[0] === 'L' ? 0 : 180) - a0) * D2R * d.r;   // a quarter point's dash centre, along the path
    offset = mod(dash / 2 - sc, per);
  }
  systems[`dash_${key}`] = { type: 'strokes', width: P.dashed, ...pen, dash: [r3(dash), r3(per - dash)], dashOffset: r3(offset), paths: [{ points, closed }] };
}
// the dashed axes: from the first dash's start to the last dash's end, a whole dash at each end
const axis = (runs) => {
  const clean = runs.filter(([a, b]) => b - a > 6 && b - a < 11);
  const lens = clean.map(([a, b]) => b - a).sort((p, q) => p - q), dash = lens[lens.length >> 1];
  const gaps = clean.slice(1).map(([a], i) => a - clean[i][0]).filter((v) => v > 13 && v < 19).sort((p, q) => p - q);
  const L = runs[runs.length - 1][1] - runs[0][0], n = Math.round((L - dash) / gaps[gaps.length >> 1]) + 1, per = (L - dash) / (n - 1);
  return { start: runs[0][0], end: runs[runs.length - 1][1], dash: r3(dash), gap: r3(per - dash), n };
};
const H = axis(M.h_axis_runs), V = axis(M.v_axis_runs);
systems.axis_h = { type: 'strokes', width: P.axis, ...pen, dash: [H.dash, H.gap], paths: [{ points: [[H.start, M.chord_y], [H.end, M.chord_y]] }] };
systems.axis_v = { type: 'strokes', width: P.axis, ...pen, dash: [V.dash, V.gap], paths: [{ points: [[600, V.start], [600, V.end]] }] };

const TEXT = [
  [['“Elements'], ['of'], ['the'], ['Mathematical'], ['Theor', 'y']],
  [['of'], ['Electricit', 'y'], ['and'], ['Ma', 'g', 'netism”']],
  [['J.J.'], ['Thomson']],
  [{ marks: '1897' }],
];
Object.assign(systems, captionSystems(CAP, TEXT, { font: P.font, color: INK, grow: P.grow }));

const doc = {
  name: '28239883-two-pins', width: 1200, height: 1200, fps: 30, loop: 1, seed: 28239883, background: '#000000',
  ref: 'arena-28239883', by: 'noir-line-2', derivedFrom: 'bell-plate',
  label: 'dashes aligned to corners: a whole number of periods per quarter, a dash centred on each quarter point, the period stretched per circle',
  source: ["reference: every circle fitted off the plate (measure.py: the solid ones through the pins, the dashed ones round them, rms 0.05-0.2 px), each dashed line's pattern (period, dash, phase) and the axes' ends read off its coverage; the pins where the solid circles meet; the caption's ink boxes from caption.py"],
  note: 'Process: one vector drawing in three pens (#dcdcdc, butt caps, srgb coverage): the circles through two pins solid, the circles round each pin and the axes dashed with the dashes aligned to corners and path ends; the caption set per word on its ink boxes. Refuses: grain, glow, tremor, any blur.',
  systems,
  display: { flat: true },
};
writeFileSync(new URL('piece.json', here), JSON.stringify(doc, null, 1) + '\n');
console.log('piece.json:', Object.keys(systems).length, 'systems; axes', H, V);
