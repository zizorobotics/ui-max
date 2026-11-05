// Lettering: single-stroke letters written with a pen, for the strokes `text` generator (strokes.js).
//
//   writeText({ text: 'IMAGINARY LANDSCAPE NO. 3', box: [73.3, 100.7, 183.3, 107.3], style: 'architect', serif: true }, { pen: 0.6 })
//     → { paths: [{ points: [[x, y, pressure], …], closed, pivot, vars, style }], ink: [x0, y0, x1, y1], letters, lines }
//
// Every letter is its centre line, as a plotter or a lettering pen draws it (Hershey's simplex fonts, Leroy and
// architects' lettering guides): SVG path data on a grid where the cap height is 10 units, y down: 0 the cap line,
// 10 the baseline; lowercase is drawn with its x-height line at 4, ascenders at 0, descenders down to 13.5, and a
// style moves those lines (xHeight, ascender, descender). Strokes run in the order a hand writes them, so a trim or a
// stagger writes the text on. Music signs (clefs, accidentals) share the grid: it is also a five-line staff whose lines
// sit at 0, 2.5, 5, 7.5 and 10.
//
// The hand is seeded: each letter its own size, baseline, lean, turn and spacing, and a smooth wobble through its
// strokes (a hand never draws the same A twice), each stroke its own weight, landing and lifting lighter; a broad nib
// (`nib`) makes strokes thick or thin by their direction. Same seed, same letters. Pure: node runs it in the unit tests.
//
// `movement` writes every stroke as movement instead (pen.js): each letter's centre line becomes a plan of overlapping pen
// movements, the plan is repeated with a hand's small errors (targets a little elsewhere, movements a little early or
// late) and the line is where the pen goes, thinner where it moves fast. `hand` writes with a writer's own letters,
// captured from a picture (tools/hand.py capture → hand.json: several real instances of each letter, the writer's
// proportions, slant, spacing, pen and how often letters join); letters it lacks come from a base style set to its lines.

// strokes.js imports this module too: only functions cross (nothing runs at load), so the cycle is safe
import { svgSubpaths, flattenSubpath } from './strokes.js';
import { pathCurve } from './curves.js';
import { makeRng, makeNoise } from './random.js';
import { fitPlan, vary, runPlan, joinPlans, mapPlan, spanOf } from './pen.js';

const D2R = Math.PI / 180;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth01 = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

// ---- the letters: [width (units), path data]; the ink runs from x 0 to x width -------------------------------------------
// Capitals, digits and most signs sit on the cap grid; LOWER marks the glyphs drawn on the lowercase lines (they move
// with the style's x-height). A lone "M x y" is a dot: the pen pressed once.
const GLYPHS = {
  A: [6, 'M0 10L3 0L6 10M1 6.6H5'],
  B: [5.4, 'M0 0V10M0 0H3A1.9 2.4 0 0 1 3 4.8H0M0 4.8H3.2A2.2 2.6 0 0 1 3.2 10H0'],
  C: [5.3, 'M5.3 1.79A3 5 0 1 0 5.3 8.21'],
  D: [5.6, 'M0 0V10M0 0H2A3.6 5 0 0 1 2 10H0'],
  E: [4.8, 'M4.8 0H0V10H4.8M0 4.8H3.8'],
  F: [4.6, 'M4.6 0H0V10M0 4.8H3.6'],
  G: [5.5, 'M5.3 1.79A3 5 0 1 0 5.46 7.87V5.5H3.4'],
  H: [5.2, 'M0 0V10M5.2 0V10M0 4.8H5.2'],
  I: [0, 'M0 0V10'],
  J: [4.4, 'M4.4 0V7.6A2.2 2.4 0 0 1 0 7.6'],
  K: [5.2, 'M0 0V10M5.2 0L0 6.4M1.6 4.43L5.2 10'],
  L: [4.4, 'M0 0V10H4.4'],
  M: [6.6, 'M0 10V0L3.3 7.5L6.6 0V10'],
  N: [5.4, 'M0 10V0L5.4 10V0'],
  O: [6, 'M3 0A3 5 0 0 0 3 10A3 5 0 0 0 3 0Z'],
  P: [5.2, 'M0 10V0H3A2.2 2.6 0 0 1 3 5.2H0'],
  Q: [6.2, 'M3 0A3 5 0 0 0 3 10A3 5 0 0 0 3 0ZM3.6 7.4L6.2 10.6'],
  R: [5.2, 'M0 10V0H3A2.2 2.6 0 0 1 3 5.2H0M2.6 5.2L5.2 10'],
  S: [5.2, 'M5 1.5C4.4 0.4 3.5 0 2.6 0C1.2 0 0.2 0.9 0.2 2.4C0.2 5.3 5.2 4.3 5.2 7.4C5.2 9 4 10 2.6 10C1.5 10 0.5 9.5 0 8.4'],
  T: [5.4, 'M0 0H5.4M2.7 0V10'],
  U: [5.2, 'M0 0V7.4A2.6 2.6 0 0 0 5.2 7.4V0'],
  V: [6, 'M0 0L3 10L6 0'],
  W: [8, 'M0 0L2 10L4 2L6 10L8 0'],
  X: [5.6, 'M0 0L5.6 10M5.6 0L0 10'],
  Y: [6, 'M0 0L3 5.2L6 0M3 5.2V10'],
  Z: [5.4, 'M0 0H5.4L0 10H5.4'],

  a: [4.4, 'M4.4 4V10M4.4 5.6C4 4.6 3.2 4 2.2 4C0.9 4 0 5.3 0 7C0 8.7 0.9 10 2.2 10C3.2 10 4 9.4 4.4 8.4'],
  b: [4.4, 'M0 0V10M0 5.6C0.4 4.6 1.2 4 2.2 4C3.5 4 4.4 5.3 4.4 7C4.4 8.7 3.5 10 2.2 10C1.2 10 0.4 9.4 0 8.4'],
  c: [4, 'M4 5.2C3.6 4.4 2.9 4 2.1 4C0.9 4 0 5.3 0 7C0 8.7 0.9 10 2.1 10C2.9 10 3.6 9.6 4 8.8'],
  d: [4.4, 'M4.4 0V10M4.4 5.6C4 4.6 3.2 4 2.2 4C0.9 4 0 5.3 0 7C0 8.7 0.9 10 2.2 10C3.2 10 4 9.4 4.4 8.4'],
  e: [4.2, 'M0 7.1H4.2C4.2 5.3 3.4 4 2.1 4C0.9 4 0 5.3 0 7C0 8.7 0.9 10 2.2 10C3 10 3.7 9.6 4.1 8.9'],
  f: [3, 'M3 0.4C2.7 0.1 2.4 0 2 0C1.3 0 0.9 0.5 0.9 1.4V10M0 4H2.8'],
  g: [4.4, 'M4.4 4V11.4C4.4 12.8 3.6 13.5 2.3 13.5C1.5 13.5 0.8 13.2 0.4 12.6M4.4 5.6C4 4.6 3.2 4 2.2 4C0.9 4 0 5.3 0 7C0 8.7 0.9 10 2.2 10C3.2 10 4 9.4 4.4 8.4'],
  h: [4.2, 'M0 0V10M0 5.6C0.4 4.6 1.2 4 2.2 4C3.4 4 4.2 4.8 4.2 6.2V10'],
  i: [0, 'M0 4V10M0 1.6'],
  j: [2, 'M2 4V11.8C2 12.9 1.5 13.5 0.7 13.5C0.4 13.5 0.2 13.4 0 13.3M2 1.6'],
  k: [4, 'M0 0V10M4 4L0 8M1.4 6.6L4 10'],
  l: [0, 'M0 0V10'],
  m: [6.8, 'M0 4V10M0 5.6C0.3 4.6 0.9 4 1.7 4C2.7 4 3.4 4.7 3.4 6V10M3.4 5.6C3.7 4.6 4.3 4 5.1 4C6.1 4 6.8 4.7 6.8 6V10'],
  n: [4.2, 'M0 4V10M0 5.6C0.4 4.6 1.2 4 2.2 4C3.4 4 4.2 4.8 4.2 6.2V10'],
  o: [4.4, 'M2.2 4C0.9 4 0 5.3 0 7C0 8.7 0.9 10 2.2 10C3.5 10 4.4 8.7 4.4 7C4.4 5.3 3.5 4 2.2 4Z'],
  p: [4.4, 'M0 4V13.5M0 5.6C0.4 4.6 1.2 4 2.2 4C3.5 4 4.4 5.3 4.4 7C4.4 8.7 3.5 10 2.2 10C1.2 10 0.4 9.4 0 8.4'],
  q: [4.4, 'M4.4 4V13.5M4.4 5.6C4 4.6 3.2 4 2.2 4C0.9 4 0 5.3 0 7C0 8.7 0.9 10 2.2 10C3.2 10 4 9.4 4.4 8.4'],
  r: [3, 'M0 4V10M0 6C0.4 4.8 1.3 4 2.4 4C2.6 4 2.8 4 3 4.1'],
  s: [3.8, 'M3.7 4.9C3.3 4.3 2.6 4 1.9 4C0.9 4 0.2 4.6 0.2 5.5C0.2 7.4 3.8 6.6 3.8 8.5C3.8 9.4 3 10 1.9 10C1.1 10 0.4 9.6 0 9'],
  t: [3, 'M1 1.4V8.6C1 9.5 1.5 10 2.2 10C2.5 10 2.8 9.9 3 9.8M0 4H2.8'],
  u: [4.2, 'M0 4V7.8C0 9.2 0.8 10 2 10C3 10 3.8 9.4 4.2 8.4M4.2 4V10'],
  v: [4.4, 'M0 4L2.2 10L4.4 4'],
  w: [6.4, 'M0 4L1.6 10L3.2 5L4.8 10L6.4 4'],
  x: [4.2, 'M0 4L4.2 10M4.2 4L0 10'],
  y: [4.4, 'M0 4L2.3 10M4.4 4L1.8 11.6C1.4 12.8 0.9 13.5 0.1 13.5'],
  z: [4, 'M0 4H4L0 10H4'],
  'ı': [0, 'M0 4V10'],
  'ȷ': [2, 'M2 4V11.8C2 12.9 1.5 13.5 0.7 13.5C0.4 13.5 0.2 13.4 0 13.3'],

  0: [5, 'M2.5 0A2.5 5 0 0 0 2.5 10A2.5 5 0 0 0 2.5 0Z'],
  1: [2.2, 'M0 1.9L2.2 0V10'],
  2: [5, 'M0.3 2.4C0.6 0.9 1.6 0 2.6 0C4 0 5 1 5 2.5C5 4.5 2.8 6 0 10H5'],
  3: [5, 'M0.2 1.4C0.8 0.4 1.7 0 2.6 0C3.9 0 4.8 1 4.8 2.4C4.8 3.8 3.8 4.7 2.2 4.7C4 4.7 5 5.8 5 7.3C5 9 3.9 10 2.5 10C1.4 10 0.4 9.4 0 8.4'],
  4: [5.2, 'M3.8 10V0L0 7H5.2'],
  5: [5, 'M4.6 0H0.6L0.2 4.4C0.8 3.9 1.7 3.6 2.6 3.6C4 3.6 5 4.8 5 6.7C5 8.7 3.9 10 2.5 10C1.4 10 0.5 9.4 0 8.4'],
  6: [5, 'M4.4 1C3.9 0.3 3.2 0 2.5 0C1 0 0 2.2 0 5.6C0 8.5 1 10 2.5 10C4 10 5 8.8 5 7C5 5.2 4 4.1 2.6 4.1C1.4 4.1 0.4 4.9 0 6.2'],
  7: [5, 'M0 0H5L1.8 10'],
  8: [5, 'M2.5 4.7C1.2 4.7 0.4 3.8 0.4 2.4C0.4 1 1.3 0 2.5 0C3.7 0 4.6 1 4.6 2.4C4.6 3.8 3.8 4.7 2.5 4.7C1 4.7 0 5.8 0 7.3C0 8.9 1.1 10 2.5 10C3.9 10 5 8.9 5 7.3C5 5.8 4 4.7 2.5 4.7Z'],
  9: [5, 'M0.6 9C1.1 9.7 1.8 10 2.5 10C4 10 5 7.8 5 4.4C5 1.5 4 0 2.5 0C1 0 0 1.2 0 3C0 4.8 1 5.9 2.4 5.9C3.6 5.9 4.6 5.1 5 3.8'],

  '.': [0, 'M0 10'],
  ',': [0.6, 'M0.6 9.5L0 11.6'],
  ':': [0, 'M0 4.4M0 10'],
  ';': [0.6, 'M0.6 4.4M0.6 9.5L0 11.6'],
  '!': [0, 'M0 0V7.2M0 10'],
  '?': [4.4, 'M0 2.2C0.2 0.8 1.1 0 2.2 0C3.5 0 4.4 0.9 4.4 2.2C4.4 3.6 3.2 4.2 2.4 4.9C2.2 5.1 2.2 5.6 2.2 7.2M2.2 10'],
  "'": [0, 'M0 0V2.6'],
  '’': [0.6, 'M0.6 0L0 2.6'],
  '‘': [0.6, 'M0 0L0.6 2.6'],
  '"': [1.2, 'M0 0V2.6M1.2 0V2.6'],
  '“': [1.6, 'M0 0L0.5 2.6M1.1 0L1.6 2.6'],
  '”': [1.6, 'M0.5 0L0 2.6M1.6 0L1.1 2.6'],
  '-': [3, 'M0 5.6H3'],
  '–': [5, 'M0 5.8H5'],
  '—': [9, 'M0 5.8H9'],
  '_': [5, 'M0 11H5'],
  '(': [1.8, 'M1.8 -0.6C0.3 1.6 0 3.8 0 5.2C0 6.6 0.3 8.8 1.8 11'],
  ')': [1.8, 'M0 -0.6C1.5 1.6 1.8 3.8 1.8 5.2C1.8 6.6 1.5 8.8 0 11'],
  '[': [1.6, 'M1.6 -0.6H0V11H1.6'],
  ']': [1.6, 'M0 -0.6H1.6V11H0'],
  '/': [4, 'M4 -0.4L0 10.4'],
  '\\': [4, 'M0 -0.4L4 10.4'],
  '|': [0, 'M0 -0.6V11'],
  '&': [5.6, 'M5.6 10L1.2 3.6C0.9 3.1 0.8 2.6 0.8 2.1C0.8 0.9 1.6 0 2.7 0C3.8 0 4.5 0.8 4.5 1.9C4.5 3.2 3.4 4 2.1 4.8C0.8 5.6 0 6.5 0 7.8C0 9.1 1 10 2.5 10C3.9 10 4.9 9.2 5.6 7.4'],
  '+': [5, 'M2.5 2.8V8.2M0 5.5H5'],
  '=': [5, 'M0 4.4H5M0 6.8H5'],
  '*': [4, 'M2 0.4V5M0 1.6L4 3.8M4 1.6L0 3.8'],
  '#': [5.6, 'M2.1 0.6L1.1 9.4M4.5 0.6L3.5 9.4M0.2 3.4H5.6M0 6.6H5.4'],
  '%': [6, 'M6 0L0 10M1.4 0A1.4 1.8 0 0 0 1.4 3.6A1.4 1.8 0 0 0 1.4 0ZM4.6 6.4A1.4 1.8 0 0 0 4.6 10A1.4 1.8 0 0 0 4.6 6.4Z'],
  '$': [5, 'M5 2C4.6 1 3.7 0.6 2.6 0.6C1.2 0.6 0.2 1.4 0.2 2.7C0.2 5.4 5 4.5 5 7.2C5 8.6 4 9.4 2.5 9.4C1.4 9.4 0.4 8.9 0 8M2.6 -0.6V10.6'],
  '@': [8, 'M5.6 3.6L5 6.8C4.9 7.6 5.3 8 5.9 8C7.2 8 8 6.4 8 5C8 2.2 6.2 0.6 4.1 0.6C1.8 0.6 0 2.6 0 5.2C0 7.9 1.9 9.8 4.3 9.8C5.6 9.8 6.6 9.4 7.4 8.8M5.4 4.6C5.2 3.9 4.6 3.4 3.9 3.4C2.8 3.4 2.2 4.6 2.2 5.8C2.2 6.8 2.8 7.6 3.6 7.6C4.5 7.6 5.1 6.8 5.2 6'],
  '<': [4, 'M4 2.4L0 5.5L4 8.6'],
  '>': [4, 'M0 2.4L4 5.5L0 8.6'],
  '~': [5, 'M0 5.8C0.6 4.8 1.4 4.6 2.5 5.4C3.6 6.2 4.4 6 5 5'],
  '°': [2, 'M1 0A1 1 0 0 0 1 2A1 1 0 0 0 1 0Z'],
  '×': [4, 'M0 3.5L4 7.5M4 3.5L0 7.5'],
  '·': [0, 'M0 5.4'],
  '…': [5, 'M0 10M2.5 10M5 10'],
};
const LOWER = new Set('abcdefghijklmnopqrstuvwxyzıȷ'.split(''));

// a looser hand: single-storey letters a print-writer uses, a cross-barred 7, an open 4
const HAND = {
  a: [4.2, 'M4.2 5.4C3.8 4.5 3.1 4 2.1 4C0.8 4 0 5.4 0 7.1C0 8.8 0.8 10 2 10C3 10 3.8 9.2 4.2 8M4.2 4V8.8C4.2 9.6 4.5 10 5 10'],
  t: [3, 'M1.1 0.8V8.4C1.1 9.4 1.6 10 2.3 10C2.6 10 2.9 9.9 3.1 9.7M0 4.1H2.9'],
  y: [4.3, 'M0 4V7.6C0 9.1 0.8 10 1.9 10C3 10 3.8 9.2 4.3 8M4.3 4V11.6C4.3 12.9 3.5 13.5 2.3 13.5C1.4 13.5 0.7 13.1 0.3 12.4'],
  7: [5, 'M0 0H5C3.6 2.6 2.4 5.6 1.8 10M1.2 5H4.2'],
};
// dynamics: a slanted, swung hand for p, mf, sfz under a staff
const DYNAMICS = {
  f: [4.6, 'M4.6 0.6C4.2 0.2 3.8 0 3.3 0C2.3 0 1.9 0.8 1.7 2L0.6 11.6C0.4 13 0 13.5 -0.8 13.5M0.5 4.2H3.6'],
  p: [4.8, 'M0.9 4.6C1.4 4.1 1.9 4 2.4 4.4L0.4 13.5M1.6 6.2C2.2 4.8 3.1 4 4 4C4.6 4 4.9 4.5 4.8 5.3C4.6 7.6 3.4 10 1.6 10C1.1 10 0.8 9.7 0.7 9.2'],
  m: [6.8, 'M0.2 5C0.6 4.3 1 4 1.4 4.1L0.8 10M1.2 6.6C1.7 4.9 2.5 4 3.2 4C3.7 4 3.9 4.4 3.8 5L3.3 10M3.7 6.6C4.2 4.9 5 4 5.7 4C6.2 4 6.4 4.4 6.3 5L5.9 8.8C5.8 9.6 6.1 10 6.8 9.6'],
  s: [3.8, 'M3.8 4.8C3.5 4.3 3 4 2.4 4C1.6 4 1 4.5 1 5.3C1 7 3 7.1 3 8.5C3 9.4 2.3 10 1.3 10C0.7 10 0.3 9.8 0 9.4'],
  z: [4.4, 'M0.6 4.4C1.4 3.9 2.6 4.6 3.6 4.2C4 4 4.3 4 4.4 4L0 10C1 9.4 2 10.2 3.2 9.8'],
  r: [3.6, 'M0.4 5C0.8 4.3 1.2 4 1.6 4.1L0.9 10M1.3 7C1.9 5 2.7 4 3.6 4.2'],
};

// marks a letter carries (NFD's combining characters), centred on the letter, y from its top (negative: higher)
const MARKS = {
  '\u0301': 'M-0.5 -0.9L0.7 -2.3', '\u0300': 'M-0.7 -2.3L0.5 -0.9', '\u0302': 'M-1.1 -1L0 -2.3L1.1 -1',
  '\u0308': 'M-0.9 -1.5M0.9 -1.5', '\u0303': 'M-1.3 -1.3C-0.9 -2 -0.4 -2.1 0 -1.7C0.4 -1.3 0.9 -1.4 1.3 -2.1',
  '\u030a': 'M0 -1A0.7 0.7 0 0 0 0 -2.4A0.7 0.7 0 0 0 0 -1Z', '\u030c': 'M-1.1 -2.3L0 -1L1.1 -2.3', '\u0304': 'M-1.1 -1.6H1.1',
  '\u0327': 'B M0 10L-0.2 11C0.6 11 1 11.4 1 11.8C1 12.4 0.4 12.6 -0.6 12.4',   // B: hangs from the baseline
};

// Music signs on the staff grid (the five lines at 0, 2.5, 5, 7.5, 10; a space is 2.5 units). Accidentals are centred
// on y 5 (the note's line or space); clefs sit where they belong on a staff: the treble clef curls round the G line
// (7.5), the bass clef's dots straddle the F line (2.5). `through`: points a smooth curve passes through; `dots`:
// [x, y, size × the pen]; `bars`: thick rules [x, y0, y1, size × the pen].
const SIGNS = {
  treble: { w: 6.2, through: [[[3.7, 8.3], [3.0, 8.6], [2.3, 8.1], [2.4, 7.0], [3.5, 6.3], [4.9, 6.9], [5.5, 8.4], [4.9, 10.0], [3.4, 10.7], [1.6, 10.3],
    [0.5, 8.9], [0.4, 7.2], [1.3, 5.6], [2.8, 4.1], [4.0, 2.6], [4.6, 0.6], [4.4, -1.6], [3.7, -3.6], [3.0, -4.4], [2.4, -3.2], [2.1, -1.2], [2.4, 1.5],
    [2.9, 5.0], [3.3, 9.0], [3.5, 12.0], [3.2, 13.6], [2.3, 14.1], [1.4, 13.5], [1.5, 12.7]]], dots: [[1.9, 12.9, 2.2]] },
  bass: { w: 7, through: [[[1.0, 2.6], [0.9, 1.3], [2.0, 0.2], [3.6, 0.0], [5.0, 0.9], [5.4, 2.8], [4.8, 5.0], [3.4, 7.0], [1.6, 8.6], [0.2, 9.6]]],
    dots: [[1.1, 2.4, 3.2], [6.7, 1.25, 1.9], [6.7, 3.75, 1.9]] },
  percussion: { w: 1.8, bars: [[0, 2.5, 7.5, 1.5], [1.8, 2.5, 7.5, 1.5]] },
  sharp: { w: 3.2, d: 'M0.9 1.1V8.4M2.3 1.6V8.9', bars: [[0, 4.4, 3.2, 1.9, 3.4], [0, 6.6, 3.2, 1.9, 5.6]] },
  flat: { w: 2.6, d: 'M0 -2.6V6.7C1.2 6 2.6 5.2 2.6 4.3C2.6 3.6 2.1 3.3 1.5 3.3C0.9 3.3 0.4 3.7 0 4.3' },
  natural: { w: 2.4, d: 'M0 0.9V7.4L2.4 6.6M2.4 9.1V2.6L0 3.4' },
};
const SIGN_CHARS = { '♯': 'sharp', '♭': 'flat', '♮': 'natural', '𝄞': 'treble', '𝄢': 'bass', '𝄥': 'percussion' };

// ---- styles: a hand's proportions and looseness ----------------------------------------------------------------
// xHeight, ascender, descender: the lowercase lines as shares of the cap height; stretch: letter width × this;
// gap: the space between letters, space: a word space (shares of the cap height); slant: degrees to the right;
// pressure: how much lighter a stroke lands and lifts; nib: a broad nib's contrast; jitter: per-letter variation
// (size and baseline as shares, rotate and slant in degrees, spacing and wobble as shares of the cap height, weight: each
// stroke's own weight ±); dot: a dot's size × the pen.
export const LETTER_STYLES = {
  architect: { xHeight: 0.6, ascender: 1, descender: 0.35, stretch: 1, gap: 0.24, space: 0.62, slant: 0, pressure: 0.08, nib: null, dot: 1.25,
    jitter: { size: 0.015, baseline: 0.01, rotate: 0.6, slant: 0.8, spacing: 0.025, wobble: 0.012, weight: 0.04 }, alternates: null },
  hand: { xHeight: 0.55, ascender: 1.05, descender: 0.4, stretch: 0.9, gap: 0.2, space: 0.55, slant: 12, pressure: 0.3, nib: null, dot: 1.4,
    jitter: { size: 0.05, baseline: 0.035, rotate: 2.5, slant: 3, spacing: 0.06, wobble: 0.035, weight: 0.12 }, alternates: HAND },
  dynamics: { xHeight: 0.62, ascender: 1.05, descender: 0.4, stretch: 1, gap: 0.08, space: 0.5, slant: 14, pressure: 0.15, nib: { angle: -30, contrast: 0.75 }, dot: 1.4,
    jitter: { size: 0.03, baseline: 0.02, rotate: 1.5, slant: 2, spacing: 0.03, wobble: 0.02, weight: 0.06 }, alternates: { ...HAND, ...DYNAMICS } },
};

// ---- glyph geometry (glyph units), flattened once per glyph and tolerance ------------------------------------
const CACHE = new Map();
// a glyph's strokes as polylines in glyph units, each { pts: [[x, y], …], closed, dot, bar? } (dot: a lone point; bar: a
// thick rule [size × the pen], drawn butt-ended)
function glyphStrokes(key, def, tol) {
  const ck = `${key}|${tol.toFixed(4)}`;
  let out = CACHE.get(ck);
  if (out) return out;
  out = [];
  const d = Array.isArray(def) ? def[1] : def.d;
  if (d) for (const sp of svgSubpaths(d)) {
    if (!sp.segs.length) { out.push({ pts: [sp.start.slice()], closed: false, dot: 1 }); continue; }
    out.push({ pts: flattenSubpath(sp, tol), closed: sp.closed, dot: 0 });
  }
  if (!Array.isArray(def)) {
    for (const pts of def.through ?? []) out.push({ pts: pathCurve(pts, { mode: 'smooth', tolerance: tol }), closed: false, dot: 0 });
    for (const [x, y, s] of def.dots ?? []) out.push({ pts: [[x, y]], closed: false, dot: s });
    for (const [x, a, b, s, y1] of def.bars ?? []) {
      // a vertical bar [x, y0, y1, size] or a slanted one [x0, y0, x1, size, y1]
      out.push(y1 != null ? { pts: [[x, a], [b, y1]], closed: false, dot: 0, bar: s } : { pts: [[x, a], [x, b]], closed: false, dot: 0, bar: s });
    }
  }
  CACHE.set(ck, out);
  return out;
}
const widthOf = (def) => (Array.isArray(def) ? def[0] : def.w);

// the glyph for one character in a style (a hand's own letters first, then the style's alternates), or a music sign
function lookup(ch, st) {
  if (st.hand?.letters.has(ch)) return { key: `${st.hand.key}:${ch}`, def: st.hand.letters.get(ch), lower: false, captured: true };
  if (st.alternates?.[ch]) return { key: `${st.name}:${ch}`, def: st.alternates[ch], lower: LOWER.has(ch) };
  if (GLYPHS[ch]) return { key: ch, def: GLYPHS[ch], lower: LOWER.has(ch) };
  const sign = SIGN_CHARS[ch];
  if (sign) return { key: `sign:${sign}`, def: SIGNS[sign], lower: false, sign: true };
  return null;
}
// known characters, for errors and tools
export function listLetters() {
  return { letters: Object.keys(GLYPHS).join(''), signs: Object.keys(SIGNS), signChars: Object.keys(SIGN_CHARS).join(''), marks: 'á à â ä ã å ǎ ā ç (any letter + these accents)', styles: Object.keys(LETTER_STYLES) };
}

// text → lines of tokens: { ch, def, key, lower, marks: [mark…] } or { space: true }; "{treble}" names a sign
function tokenize(text, st, where) {
  const lines = [];
  for (const raw of String(text).normalize('NFD').split('\n')) {
    const line = [];
    for (let i = 0; i < raw.length; i++) {
      let ch = raw[i];
      const cp = raw.codePointAt(i);
      if (cp > 0xffff) { ch = String.fromCodePoint(cp); i++; }
      if (ch === '{') {
        const close = raw.indexOf('}', i);
        const name = close > i ? raw.slice(i + 1, close) : '';
        if (!SIGNS[name]) throw new Error(`${where}: unknown sign "{${name}}" (signs: ${Object.keys(SIGNS).map((s) => `{${s}}`).join(' ')})`);
        line.push({ ch: `{${name}}`, key: `sign:${name}`, def: SIGNS[name], lower: false, sign: true, marks: [] });
        i = close;
        continue;
      }
      if (MARKS[ch]) {
        const prev = line[line.length - 1];
        if (!prev || prev.space) throw new Error(`${where}: an accent with no letter under it in "${raw.normalize('NFC')}"`);
        prev.marks.push(ch);
        if (prev.ch === 'i' || prev.ch === 'j') Object.assign(prev, lookup(prev.ch === 'i' ? 'ı' : 'ȷ', st), { ch: prev.ch });   // í: the accent replaces the dot
        continue;
      }
      if (ch === ' ' || ch === '\t' || ch === '\u00a0') { line.push({ space: true, ch }); continue; }
      const g = lookup(ch, st);
      if (!g) throw new Error(`${where}: no letter for "${ch}" (U+${cp.toString(16).toUpperCase().padStart(4, '0')}); written: ${listLetters().letters} ${listLetters().signChars}, accented letters, {${Object.keys(SIGNS).join('} {')}}`);
      line.push({ ch, ...g, marks: [] });
    }
    lines.push(line);
  }
  return lines;
}

// ---- hands: a writer's letters, captured from a picture -------------------------------------------------------------
// hand.json (tools/hand.py capture writes it): { hand: 1, name, base (the style for letters it lacks), metrics: { xHeight,
// ascender, descender, slant, gap, space, stretch } (as a style's), pen: { pressure, … }, movement: { overlap, … }, jitter:
// { … }, joins (0..1: how often the writer joins two letters), letters: { "a": [ { w, s: [[x, y, p, x, y, p, …], …] }, … ] } }.
// Letters are upright centre lines on the cap grid (cap line 0, baseline 10, ink from x 0 to w), p the pen's relative
// width there; a stroke of one point is a dot. Each letter keeps several real instances: writing picks one at random.
const HANDS = new Map(), HAND_OBJECTS = new WeakMap();
const HAND_METRICS = ['xHeight', 'ascender', 'descender', 'stretch', 'gap', 'space', 'slant'];
let handNo = 0;
function parseHand(h, where) {
  if (typeof h === 'string') {
    let got = HANDS.get(h);
    if (got) return got;
    let j;
    try { j = JSON.parse(h); } catch (e) { throw new Error(`${where}: hand is not JSON (${e.message}): give the hand itself or "file:hand.json"`); }
    got = readHand(j, where);
    if (HANDS.size >= 16) HANDS.clear();
    HANDS.set(h, got);
    return got;
  }
  if (h && typeof h === 'object' && !Array.isArray(h)) {
    let got = HAND_OBJECTS.get(h);
    if (!got) { got = readHand(h, where); HAND_OBJECTS.set(h, got); }
    return got;
  }
  throw new Error(`${where}: hand must be a hand (tools/hand.py capture writes one) or "file:hand.json", got ${JSON.stringify(h)?.slice(0, 60)}`);
}
function readHand(j, where) {
  if (!j || j.hand !== 1 || !j.letters || typeof j.letters !== 'object') throw new Error(`${where}: hand: not a hand (it needs "hand": 1 and "letters"; tools/hand.py capture writes one)`);
  const letters = new Map();
  for (const [ch, list] of Object.entries(j.letters)) {
    if (!Array.isArray(list) || !list.length) throw new Error(`${where}: hand "${j.name}": letter "${ch}" needs a list of instances`);
    letters.set(ch, list.map((inst, i) => {
      if (!isNum(inst?.w) || !Array.isArray(inst.s)) throw new Error(`${where}: hand "${j.name}": letter "${ch}" instance ${i} needs w and s`);
      return { w: inst.w, strokes: inst.s.map((f) => {
        if (!Array.isArray(f) || !f.length || f.length % 3 || !f.every(isNum)) throw new Error(`${where}: hand "${j.name}": letter "${ch}": a stroke is a flat list of x, y, p`);
        const pts = [], pr = [];
        for (let k = 0; k < f.length; k += 3) { pts.push([f[k], f[k + 1]]); pr.push(f[k + 2]); }
        if (pts.length === 1) return { pts, pr, closed: false, dot: pr[0] };
        const a = pts[0], b = pts[pts.length - 1];
        return { pts, pr, closed: pts.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, dot: 0 };
      }) };
    }));
  }
  const base = j.base ?? 'hand';
  if (!LETTER_STYLES[base]) throw new Error(`${where}: hand "${j.name}": base must be ${Object.keys(LETTER_STYLES).join(', ')}, got "${base}"`);
  return { key: `hand${++handNo}`, name: String(j.name ?? 'hand'), base, letters, metrics: j.metrics ?? {}, pen: j.pen ?? {}, movement: j.movement ?? null, jitter: j.jitter ?? null, joins: isNum(j.joins) ? clamp(j.joins, 0, 1) : 0 };
}

// the style asked for, with the item's own overrides; a hand sets its base style to the writer's lines, pen and variation
function resolveStyle(o, where) {
  const hand = o.hand != null ? parseHand(o.hand, where) : null;
  const name = o.style ?? hand?.base ?? 'architect';
  const style = LETTER_STYLES[name];
  if (!style) throw new Error(`${where}: style must be ${Object.keys(LETTER_STYLES).join(', ')}, got "${o.style}"`);
  const base = { ...style, jitter: { ...style.jitter } };
  if (hand) {
    for (const k of HAND_METRICS) if (isNum(hand.metrics[k])) base[k] = hand.metrics[k];
    if (isNum(hand.pen.pressure)) base.pressure = hand.pen.pressure;
    if (hand.jitter) for (const [k, v] of Object.entries(hand.jitter)) if (k in base.jitter && isNum(v)) base.jitter[k] = v;
  }
  const st = { ...base, name, hand };
  for (const k of ['xHeight', 'ascender', 'descender', 'stretch', 'gap', 'space', 'slant', 'pressure', 'dot']) {
    if (o[k] != null) { if (!isNum(o[k])) throw new Error(`${where}: ${k} must be a number, got ${JSON.stringify(o[k])}`); st[k] = o[k]; }
  }
  // jitter: a number scales the style's own variation (0: a mechanical hand), an object sets each kind
  const j = o.jitter;
  if (j == null) st.jitter = { ...base.jitter };
  else if (isNum(j)) st.jitter = Object.fromEntries(Object.entries(base.jitter).map(([k, v]) => [k, v * j]));
  else if (typeof j === 'object' && !Array.isArray(j)) {
    for (const [k, v] of Object.entries(j)) if (!(k in base.jitter) || !isNum(v)) throw new Error(`${where}: jitter.${k}: takes numbers for ${Object.keys(base.jitter).join(', ')}`);
    st.jitter = { ...base.jitter, ...j };
  } else throw new Error(`${where}: jitter must be a number (× the style's variation) or { ${Object.keys(base.jitter).join(', ')} }, got ${JSON.stringify(j)}`);
  // nib: contrast (a number, the edge at −30°) or { angle, contrast }; 0 or false: a round pen; null: the style's
  const nb = o.nib != null ? o.nib : base.nib;
  if (nb == null || nb === 0 || nb === false) st.nib = null;
  else if (isNum(nb)) st.nib = { angle: -30, contrast: clamp(nb, 0, 1) };
  else if (typeof nb === 'object' && isNum(nb.contrast ?? 0.6) && isNum(nb.angle ?? -30)) st.nib = { angle: nb.angle ?? -30, contrast: clamp(nb.contrast ?? 0.6, 0, 1) };
  else throw new Error(`${where}: nib must be a contrast 0..1 or { angle: degrees, contrast }, got ${JSON.stringify(nb)}`);
  return st;
}

// movement: how the pen moves (pen.js). overlap: how much one movement runs into the next (0 stops at every target, 0.7
// is fast and round); sigma: each movement's spread in log time; stop: how far the pen slows into a sharp corner; place
// (units of the 10-unit cap grid), time (share), turn (degrees), spread (share): the hand's errors from one writing to the
// next; speed: how much faster strokes thin (width × (speed / median) ^ −speed); dots: marks per movement instead of a
// line (0: a line), spaced by the pen's speed; reach: how close (units) a letter's last stroke must end to the next
// letter's first for the two to join. (A strokes item's `motion` is its elements' animation; this is the pen's.)
export const MOVEMENT = { overlap: 0.45, sigma: 0.3, stop: 0.8, place: 0.12, time: 0.12, turn: 4, spread: 0.08, speed: 0.15, dots: 0, reach: 4 };
function resolveMotion(o, st, where) {
  const m = o.movement ?? (st.hand ? true : null);
  if (m == null || m === false) return null;
  const out = { ...MOVEMENT };
  for (const [k, v] of Object.entries(st.hand?.movement ?? {})) if (k in MOVEMENT && isNum(v)) out[k] = v;
  if (m === true) return out;
  if (typeof m !== 'object' || Array.isArray(m)) throw new Error(`${where}: movement must be true, false or { ${Object.keys(MOVEMENT).join(', ')} }, got ${JSON.stringify(m)}`);
  for (const [k, v] of Object.entries(m)) {
    if (!(k in MOVEMENT) || !isNum(v)) throw new Error(`${where}: movement.${k}: takes numbers for ${Object.keys(MOVEMENT).join(', ')}`);
    out[k] = v;
  }
  out.overlap = clamp(out.overlap, 0, 0.8);
  out.sigma = clamp(out.sigma, 0.05, 1);
  return out;
}

// a stroke's fitted plan in its glyph's own units, once per glyph, instance and motion (the variation comes after)
const PLANS = new Map();
function planOf(key, s, mo) {
  const ck = `${key}|${mo.overlap}|${mo.sigma}|${mo.stop}`;
  let p = PLANS.get(ck);
  if (!p) {
    p = fitPlan(s.pts, { overlap: mo.overlap, sigma: mo.sigma, stop: mo.stop, pressure: s.pr ?? null });
    if (PLANS.size > 4000) PLANS.clear();
    PLANS.set(ck, p);
  }
  return p;
}
// the same plan run backwards (the pen goes from its last target to where it landed)
function reversePlan(p) {
  if (!p.moves.length) return p;
  const K = p.moves.length, pts = [p.start, ...p.moves.map((m) => m.to)], pr = [p.p0 ?? 1, ...p.moves.map((m) => m.p ?? 1)];
  const t0s = p.moves.map((m) => m.t0), tEnd = t0s[K - 1];
  return { start: pts[K], p0: pr[K], moves: p.moves.map((_, i) => {
    const m = p.moves[K - 1 - i];   // retraced: from its own target back to where it began, turning the other way
    return { to: pts[K - 1 - i], turn: -(m.turn ?? 0), t0: tEnd - t0s[K - 1 - i], sigma: m.sigma, p: pr[K - 1 - i] };
  }) };
}
const planEnd = (p) => (p.moves.length ? p.moves[p.moves.length - 1].to : p.start);

// lowercase lines: drawn with x-height 6 and descenders 3.5 below the baseline (heights above it, in units); the style's
// lines map them piecewise
function zoneMap(st) {
  const X = st.xHeight * 10, A = st.ascender * 10, Dn = st.descender * 10;
  return (h) => (h >= 6 ? X + (h - 6) * (A - X) / 4 : h >= 0 ? h * X / 6 : h * Dn / 3.5);
}

// serifs where a stem meets a guide line: a short cross stroke at each open end that lands on the cap line, the x-height
// line, the baseline or the descender line coming in steeply; horizontal arms get a short downward or upward tick
function serifsOf(strokes, len) {
  const out = [], lines = [0, 4, 10, 13.5];
  for (const s of strokes) {
    if (s.dot || s.closed || s.bar || s.pts.length < 2) continue;
    for (const end of [0, 1]) {
      const p = end ? s.pts[s.pts.length - 1] : s.pts[0];
      const q = end ? s.pts[s.pts.length - 2] : s.pts[1];
      const dx = p[0] - q[0], dy = p[1] - q[1], L = Math.hypot(dx, dy);
      if (L < 1e-6) continue;
      const onLine = lines.some((y) => Math.abs(p[1] - y) < 0.35);
      if (onLine && Math.abs(dy) / L > 0.5) out.push({ pts: [[p[0] - len, p[1]], [p[0] + len, p[1]]], closed: false, dot: 0, serif: true });
      else if (Math.abs(dx) / L > 0.9 && Math.abs(dy) / L < 0.2 && (p[1] < 3 || p[1] > 7)) {
        const dir = p[1] < 5 ? 1 : -1;
        out.push({ pts: [[p[0], p[1]], [p[0], p[1] + dir * len * 1.4]], closed: false, dot: 0, serif: true });
      }
    }
  }
  return out;
}

// a polyline with no segment longer than `step`, and its own per-point values (if any) carried along
function densifyWith(pts, own, step) {
  const out = [pts[0]], ov = own ? [own[0]] : null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    for (let k = 1; k < m; k++) { out.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]); if (ov) ov.push(own[i - 1] + (own[i] - own[i - 1]) * k / m); }
    out.push(b);
    if (ov) ov.push(own[i]);
  }
  return { pts: out, own: ov };
}

// ---- writing ---------------------------------------------------------------------------------------------------
// writeText(o, { tolerance, pen }) → { paths, ink, letters, lines }. o: text, style, size (the cap height, px), at
// ([x, y]: the first line's baseline, left / centre / right by align), box ([x0, y0, x1, y1]: the written ink lands on
// it, boxFit 'stretch' | 'height' | 'width': side to side only, standing on at's baseline at size), angle (degrees,
// clockwise: turns the block about at or the box's centre), letterSpacing (px), lineHeight (× size; a hand's own by
// default), slant, stretch, jitter, seed, serif, nib, pressure, case, hand, movement, joins, pick. pen: the pen's width in px
// (the box fit counts its half on every side).
export function writeText(o, { tolerance = 0.25, pen = 1, where = 'text' } = {}) {
  const st = resolveStyle(o, where);
  const size = o.size ?? 12;
  if (!(isNum(size) && size > 0)) throw new Error(`${where}: size must be the cap height in px (> 0), got ${JSON.stringify(o.size)}`);
  if (o.box != null && !(Array.isArray(o.box) && o.box.length === 4 && o.box.every(isNum) && o.box[2] > o.box[0] && o.box[3] > o.box[1])) throw new Error(`${where}: box must be [x0, y0, x1, y1] px (the ink box measured in the reference), got ${JSON.stringify(o.box)}`);
  if (!['left', 'center', 'right'].includes(o.align ?? 'left')) throw new Error(`${where}: align must be left, center or right, got "${o.align}"`);
  if (!['stretch', 'height', 'width'].includes(o.boxFit ?? 'stretch')) throw new Error(`${where}: boxFit must be stretch, height or width, got "${o.boxFit}"`);
  let text = o.text ?? '';
  if (typeof text !== 'string') text = String(text);
  if (o.case === 'upper') text = text.toUpperCase(); else if (o.case === 'lower') text = text.toLowerCase();
  else if (o.case != null) throw new Error(`${where}: case must be upper or lower, got "${o.case}"`);
  const lines = tokenize(text, st, where);
  const mo = resolveMotion(o, st, where);
  if (o.pick != null && !['any', 'typical'].includes(o.pick)) throw new Error(`${where}: pick must be any (one of a hand's instances at random) or typical, got "${o.pick}"`);
  const joinP = o.joins ?? st.hand?.joins ?? 0;
  if (!isNum(joinP) || joinP < 0 || joinP > 1) throw new Error(`${where}: joins must be 0..1 (how often two letters of a word join), got ${JSON.stringify(o.joins)}`);
  // at the box's height when fitting, so the curves flatten at the size they are drawn
  const capPx = o.box && o.boxFit !== 'width' ? (o.box[3] - o.box[1]) * 0.8 : size, u = capPx / 10;
  const tol = Math.max(0.01, tolerance / Math.max(u, 1e-6));
  const rng = makeRng(((o.seed ?? 1) * 7919 + 13) | 0), noise = makeNoise((o.seed ?? 1) + 101);
  const penRng = makeRng(((o.seed ?? 1) * 104729 + 71) | 0);   // the pen's own errors: movement changes strokes, not where letters go
  const J = st.jitter, zone = zoneMap(st), slant0 = (o.slant ?? st.slant);
  const serifLen = o.serif == null || o.serif === false ? 0 : o.serif === true ? 0.9 : o.serif;
  if (!isNum(serifLen) || serifLen < 0) throw new Error(`${where}: serif must be true or a length in units (0.9 = 9 % of the cap height), got ${JSON.stringify(o.serif)}`);
  const ls = (o.letterSpacing ?? 0) / u, lh = (o.lineHeight ?? (isNum(st.hand?.metrics.lineHeight) ? st.hand.metrics.lineHeight : 1.6)) * 10;
  const strokes = [], letters = [], lineSpans = [];
  let letterNo = 0, wordNo = 0;
  lines.forEach((line, L) => {
    let pen0 = 0;
    const yBase = L * lh;
    wordNo++;
    for (const tk of line) {
      if (tk.space) { pen0 += st.space * 10 + ls; wordNo++; continue; }
      // this letter's hand: its own size, baseline, lean, turn and spacing; a smooth wobble field through its strokes (a
      // pen in motion varies by its movements instead)
      const r = () => 2 * rng() - 1;
      const dS = 1 + J.size * r(), dB = J.baseline * 10 * r(), dRot = J.rotate * r() * D2R, dSl = J.slant * r(), dSp = J.spacing * 10 * r();
      const wob = mo ? 0 : J.wobble * 10, ox = rng() * 100, oy = rng() * 100, fq = 0.11;
      // a captured letter: one of the writer's instances (pick "typical": always the most typical one)
      const ni = tk.captured ? tk.def.length : 0, k = ni > 1 && o.pick !== 'typical' ? Math.min(ni - 1, Math.floor(rng() * ni)) : 0, inst = ni ? tk.def[k] : null;
      const sx = tk.sign ? 1 : st.stretch, w0 = inst ? inst.w : widthOf(tk.def), w = w0 * sx;
      const tanS = Math.tan((slant0 + dSl) * D2R);
      // the letter turns and grows about its middle on the baseline grid (a captured one about its x-height's middle)
      const cx = w / 2, cy = tk.captured ? 10 - 5 * st.xHeight : 5;
      const place = (x0, y0) => {
        // lowercase lines, width, wobble, slant, turn and size, then onto the line
        let x = x0 * sx, y = y0;
        if (tk.lower) y = 10 - zone(10 - y);
        if (wob) { x += wob * noise.noise2(x * fq + ox, y * fq + oy); y += wob * noise.noise2(x * fq + oy + 37, y * fq + ox + 11); }
        x += (10 - y) * tanS;
        const c = Math.cos(dRot), s = Math.sin(dRot), rx = x - cx, ry = y - cy;
        x = cx + (c * rx - s * ry) * dS; y = cy + (s * rx + c * ry) * dS;
        return [pen0 + x, yBase + y - 10 + dB];   // y 0 is this line's baseline
      };
      // a pen in motion fits its plans to finely flattened letters (it samples them again as it moves)
      const src = inst ? inst.strokes : glyphStrokes(tk.key, tk.def, mo ? 0.02 : tol);
      const all = serifLen > 0 && !tk.sign && !tk.captured ? src.concat(serifsOf(src, serifLen)) : src;
      const k0 = strokes.length, rec = { letter: letterNo, line: L, word: wordNo };
      const add = (key, s, j) => {
        if (mo && !s.dot && !s.bar && s.pts.length > 1) {
          const v = vary(planOf(key, s, mo), penRng, { place: mo.place, time: mo.time, turn: mo.turn, spread: mo.spread });
          strokes.push({ ...rec, plan: mapPlan(v, place), closed: false, dot: 0, stroke: j });
        } else strokes.push({ ...rec, pts: s.pts.map(([x, y]) => place(x, y)), pr: s.pr, closed: s.closed, dot: s.dot, bar: s.bar, stroke: j });
      };
      all.forEach((s, j) => add(`${tk.key}|${k}|${j}|${serifLen}`, s, j));
      // accents: over the letter's middle, from its top (the drawn x-height line 4 for lowercase, which place() moves with
      // the style; a captured lowercase letter's own x-height line; the cap line otherwise), or under it
      for (const m of tk.marks) {
        const below = MARKS[m].startsWith('B ');
        const top = tk.captured ? (LOWER.has(tk.ch) ? 10 - st.xHeight * 10 : 0) : tk.lower ? 4 : 0;
        svgSubpaths(below ? MARKS[m].slice(2) : MARKS[m]).forEach((sp, q) => {
          const pts = (sp.segs.length ? flattenSubpath(sp, mo ? 0.02 : tol) : [sp.start]).map(([x, y]) => [w0 / 2 + x, below ? y : top + y]);
          add(`mark|${m}|${q}|${w0}|${top}`, { pts, closed: sp.closed, dot: sp.segs.length ? 0 : 1 }, strokes.length - k0);
        });
      }
      letters.push({ ch: tk.ch, line: L, x: pen0, width: w });
      letterNo++;
      pen0 += w + st.gap * 10 + dSp + ls;
    }
    lineSpans.push({ width: Math.max(0, pen0 - st.gap * 10 - ls) });
  });

  // the pen in motion: two letters of a word join where one's stroke ends near the next one's start (joins: how often a
  // writer does), then every plan is run: the line is where the pen goes, its speed thins it
  if (mo) {
    if (joinP > 0) {
      const live = new Map();   // letter → its strokes that can still join (with plans), merged strokes included
      for (const s of strokes) if (s.plan && s.plan.moves.length) (live.get(s.letter) ?? live.set(s.letter, []).get(s.letter)).push(s);
      for (let a = 0; a + 1 < letterNo; a++) {
        const A = live.get(a), Bs = live.get(a + 1);
        if (!A?.length || !Bs?.length || A[0].word !== Bs[0].word || penRng() >= joinP) continue;
        // the closest end of a stroke of this letter (on its right half) to a start of the next (on its left half)
        const midA = letters[a].x + letters[a].width / 2, midB = letters[a + 1].x + letters[a + 1].width / 2;
        let best = null;
        for (const sa of A) for (const ra of sa.merged ? [false] : [false, true]) {
          const ea = ra ? sa.plan.start : planEnd(sa.plan);
          if (ea[0] < midA - 0.5) continue;
          for (const sb of Bs) for (const rb of sb.merged ? [] : [false, true]) {
            const eb = rb ? planEnd(sb.plan) : sb.plan.start;
            if (eb[0] > midB + 0.5) continue;
            const d = Math.hypot(eb[0] - ea[0], eb[1] - ea[1]);
            if (d < mo.reach && (!best || d < best.d)) best = { d, sa, ra, sb, rb };
          }
        }
        if (!best) continue;
        const { sa, ra, sb, rb } = best;
        sa.plan = joinPlans(ra ? reversePlan(sa.plan) : sa.plan, rb ? reversePlan(sb.plan) : sb.plan);
        sa.merged = true;
        sb.plan = null;
        Bs.splice(Bs.indexOf(sb), 1, sa);
      }
    }
    const out = [];
    for (const s of strokes) {
      if (s.plan === null) continue;   // joined into the stroke before it
      if (!s.plan) { out.push(s); continue; }
      const run = runPlan(s.plan, mo.dots > 0 ? { dt: spanOf(mo.sigma) / mo.dots } : { step: tol });
      if (mo.dots > 0) { run.pts.forEach((p, i) => out.push({ ...s, plan: undefined, pts: [p], dot: run.pressure[i], mark: true })); continue; }
      const moving = run.speed.filter((v) => v > 0).sort((a, b) => a - b), mid = moving.length ? moving[moving.length >> 1] : 1;
      const base = run.pressure.map((p, i) => p * clamp(Math.pow(Math.max(run.speed[i], 1e-3 * mid) / mid, -mo.speed), 0.6, 1.4));
      out.push({ ...s, plan: undefined, pts: run.pts, base });
    }
    strokes.length = 0;
    strokes.push(...out);
  }

  // pressure along each stroke: lighter where the pen lands and lifts, the stroke's own weight, a broad nib's angle (a
  // pen in motion or a captured letter brings its own pressure along the stroke)
  const nib = st.nib, nibA = nib ? nib.angle * D2R : 0;
  for (const s of strokes) {
    const wgt = 1 + J.weight * (2 * rng() - 1);
    if (s.dot) { const d = [...s.pts[0], (s.mark ? s.dot : s.dot === 1 ? st.dot : s.dot) * wgt]; s.pts = [d, d.slice()]; continue; }   // a dot: the pen pressed in one place (a mark of a pen in motion: as wide as the pen)
    if (s.bar) { s.pts = s.pts.map((p) => [...p, s.bar]); continue; }
    // pressure that changes along a stroke needs points to change at: a straight stem is cut every 0.4 units
    let pts = s.pts, own = s.base ?? s.pr ?? null;
    if (!s.base && st.pressure > 0 && !s.closed) ({ pts, own } = densifyWith(pts, own, 0.4));
    const n = pts.length, cum = [0];
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const len = cum[n - 1] || 1e-6, ramp = Math.min(0.2 * len, 1.5);
    const dirW = (i) => {   // the nib's width along segment i → i + 1
      const a = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
      return 1 - nib.contrast + nib.contrast * Math.abs(Math.sin(a - nibA));
    };
    s.pts = pts.map((p, i) => {
      let pr = wgt * (1 - st.pressure * (1 - smooth01(cum[i] / ramp)) * (s.closed ? 0 : 1) - st.pressure * (1 - smooth01((len - cum[i]) / ramp)) * (s.closed ? 0 : 1));
      if (own) pr *= own[i];
      if (nib && n > 1) pr *= i === 0 ? dirW(0) : i === n - 1 ? dirW(n - 2) : (dirW(i - 1) + dirW(i)) / 2;
      return [p[0], p[1], Math.max(pr, 0.05)];
    });
  }

  // align each line, then onto the page: a box (the ink lands on it) or at + size; then the turn
  const align = o.align ?? 'left', A = align === 'center' ? 0.5 : align === 'right' ? 1 : 0;
  if (A) for (const s of strokes) for (const p of s.pts) p[0] -= A * lineSpans[s.line].width;
  const r0 = 0.5 * pen;
  // the outermost ink along one axis (0: x, 1: y) at scale a: where a centre line ± its own radius (px: the pen does not
  // scale with the letters) reaches furthest
  const extreme = (axis, a) => {
    let lo = null, hi = null;
    for (const s of strokes) for (const p of s.pts) {
      const v = a * p[axis], rp = r0 * p[2];
      if (!lo || v - rp < lo.e) lo = { e: v - rp, at: p[axis], r: rp };
      if (!hi || v + rp > hi.e) hi = { e: v + rp, at: p[axis], r: rp };
    }
    return { lo, hi };
  };
  // the scale whose outermost ink spans a0..a1 (a few rounds: which point is outermost can change with the scale)
  const fitAxis = (axis, a0, a1, a) => {
    for (let k = 0; k < 4; k++) { const { lo, hi } = extreme(axis, a); a = Math.max((a1 - a0 - lo.r - hi.r) / Math.max(hi.at - lo.at, 1e-9), 1e-6); }
    return a;
  };
  if (!strokes.length) return { paths: [], ink: null, letters, lines: lineSpans.length };
  let ax, ay, bx, by, pivot;
  if (o.box && o.boxFit === 'width') {
    // side to side on the box, the letters standing on at's baseline at size: a word written back where it was, its
    // letters as tall as the writer's (a picked instance's own extent does not resize the word)
    if (!(Array.isArray(o.at) && o.at.length >= 2 && o.at.every(isNum))) throw new Error(`${where}: boxFit "width" needs at: [x, baseline] (the box sets x, at the baseline) and size (the cap height)`);
    const [X0, Y0, X1, Y1] = o.box;
    ay = size / 10; by = o.at[1];
    ax = fitAxis(0, X0, X1, ay);
    bx = X0 - extreme(0, ax).lo.e;
    pivot = [(X0 + X1) / 2, (Y0 + Y1) / 2];
  } else if (o.box) {
    const [X0, Y0, X1, Y1] = o.box, tall = (o.boxFit ?? 'stretch') === 'height';
    ay = fitAxis(1, Y0, Y1, u);
    ax = tall ? ay : fitAxis(0, X0, X1, u);
    const ey = extreme(1, ay), ex = extreme(0, ax);
    by = Y0 - ey.lo.e;
    const w = ex.hi.e - ex.lo.e, left = !tall || align === 'left' ? X0 : align === 'center' ? (X0 + X1 - w) / 2 : X1 - w;
    bx = left - ex.lo.e;
    pivot = [(X0 + X1) / 2, (Y0 + Y1) / 2];
  } else {
    if (o.at != null && !(Array.isArray(o.at) && o.at.length >= 2 && o.at.every(isNum))) throw new Error(`${where}: at must be [x, y] px (the first line's baseline), got ${JSON.stringify(o.at)}`);
    const at = o.at ?? [0, 0];
    ax = ay = size / 10; bx = at[0]; by = at[1];
    pivot = [at[0], at[1]];
  }
  const ang = (o.angle ?? 0) * D2R, ca = Math.cos(ang), sa = Math.sin(ang);
  const toPage = (p) => {
    const x = ax * p[0] + bx - pivot[0], y = ay * p[1] + by - pivot[1];
    return [pivot[0] + ca * x - sa * y, pivot[1] + sa * x + ca * y, p[2]];
  };
  // every stroke turns and grows about its letter's middle (an element's pivot)
  const centres = new Map();
  for (const s of strokes) {
    const c = centres.get(s.letter) ?? (centres.set(s.letter, [Infinity, Infinity, -Infinity, -Infinity]), centres.get(s.letter));
    for (const p of s.pts) { c[0] = Math.min(c[0], p[0]); c[1] = Math.min(c[1], p[1]); c[2] = Math.max(c[2], p[0]); c[3] = Math.max(c[3], p[1]); }
  }
  const nLetters = letterNo, nLines = lineSpans.length;
  const paths = strokes.map((s) => {
    const c = centres.get(s.letter);
    const path = { points: s.pts.map(toPage), closed: s.closed, pivot: toPage([(c[0] + c[2]) / 2, (c[1] + c[3]) / 2, 1]).slice(0, 2),
      vars: { letter: s.letter, letters: nLetters, line: s.line, lines: nLines }, layout: 'xyp' };
    if (s.dot) path.style = { cap: 'round' };
    else if (s.bar) path.style = { cap: 'butt' };
    return path;
  });
  // the ink box on the page (unturned: what a box fit lands on)
  const ex = extreme(0, ax), ey = extreme(1, ay);
  const ink = [ex.lo.e + bx, ey.lo.e + by, ex.hi.e + bx, ey.hi.e + by];
  return { paths, ink, letters, lines: nLines, scale: [ax, ay] };
}

// a music sign placed on a staff: name, x (its left edge), top (the staff's top line), sp (the space between lines) → the
// same paths as writeText, with pressure from a broad nib
export function signPaths(name, { x, top, sp, tolerance = 0.25, nib = { angle: -30, contrast: 0.6 }, seed = 1 } = {}) {
  if (!SIGNS[name]) throw new Error(`clef: unknown sign "${name}" (signs: ${Object.keys(SIGNS).join(', ')})`);
  const u = sp / 2.5;   // the grid's staff spaces are 2.5 units
  return writeText({ text: `{${name}}`, at: [x, top + 10 * u], size: 10 * u, jitter: 0, nib, pressure: 0.12, seed }, { tolerance }).paths;
}
export const SIGN_NAMES = Object.keys(SIGNS);
