// Writes piece.json for arena-4083612 from the captured hand (every word on its own box and baseline) and the
// measured layout. node sketches/zine-flyer/4083612-chromance-letter/measure/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const piece = join(here, '..');
const hand = JSON.parse(readFileSync(join(piece, 'chromance-letter.json'), 'utf8'));
const S = JSON.parse(readFileSync(join(here, 'settings.json'), 'utf8'));
const W = 1755, H = 2418;

const words = [];
let seed = 200;
for (const line of hand.from.lines) {
  for (const w of line.words) {
    words.push({ shape: 'text', text: w.text, hand: 'file:chromance-letter.json', box: w.box, boxFit: 'width',
      at: [w.box[0], w.baseline], size: line.cap * (S.capScale ?? 1), slant: line.slant, seed: seed++, pick: S.pick ?? 'typical' });
  }
}

const uv = (x0, y0, x1, y1) => [x0 / W, y0 / H, x1 / W, y1 / H].map((v) => Math.round(v * 10000) / 10000);
const card = (color, rect, extra = {}) => ({ src: { text: '', background: color, width: 8, height: 8 }, mask: 'none', rect, ...extra });

const layers = [
  // the disc heaps: the reference's own photograph (its toner blurred out), printed again by the engine's toner
  { src: '@scan', rect: [0, 390, W, 361], crop: uv(0, 390, W, 751), fit: 'stretch', mask: 'none', tone: S.discs },
  { src: '@scan', rect: [0, 1611, W, H - 1611], crop: uv(0, 1611, W, H), fit: 'stretch', mask: 'none', tone: S.discs },
  // the ear block (the reference's own, lent under the policy), its own toner
  { src: '@scan', rect: [755, 1696, W - 755, H - 1696], crop: uv(755, 1696, W, H), fit: 'stretch', mask: 'none', tone: S.ear },
  // the face close-up: a stand-in (Sonia in Time's closed eye), never the reference's own
  { src: '@face', rect: [0, 0, 887, 522], crop: S.faceCrop, fit: 'cover', mask: 'none', tone: S.face },
  // the logo box: a black rounded card with a white one inside, the traced logo printed in ink on it
  card(S.ink, [884, -30, W - 884 + 2, 423], { edge: { radius: 26 } }),
  card(S.paper, [890, -30, W - 890 - 6, 414], { edge: { radius: 20 } }),
  { src: '@logo', rect: [897, 4, 850, 377], mask: 'none', blend: 'multiply', ink: S.ink, paper: '#ffffff' },
  // the window's two rules, the side credit and the closing arrow
  card(S.ink, [0, 752, W, 4]),
  card(S.ink, [0, 1607, W, 4]),
  { src: '@credit', rect: [1700, 1334, 55, 277], mask: 'none', blend: 'multiply', ink: S.ink, paper: '#ffffff' },
  { src: '@arrow', rect: [1540, 1505, 150, 75], mask: 'none', blend: 'multiply', ink: S.ink, paper: '#ffffff' },
];

const doc = {
  name: '4083612-chromance-letter', ref: 'arena-4083612', by: 'toner-grit-2',
  label: S.label,
  source: S.source,
  note: S.note,
  width: W, height: H, fps: 30, loop: 0, seed: 4,
  images: {
    scan: 'scan_soft.png',
    face: '/collection/arena/xerographies-photostat-photocopy-xerox/5328912-sonia-landy-sheridan-sonia-in-time-1970/original.jpg',
    logo: 'logo_ink.png', credit: 'credit_ink.png', arrow: 'arrow_ink.png',
  },
  background: [0, 0, 0],
  systems: {
    letter: { type: 'strokes', color: [1, 1], blend: 'max', cap: 'round', join: 'round', width: S.pen, generate: words },
  },
  post: [
    ['paper', { tone: S.paper, ink: S.ink, fibre: 0, vignette: 0, mottle: 0, tooth: 0, bleed: S.bleed ?? 0, noise: 0, seed: 1 }],
    ['collage', { canvas: [W, H], seed: 4, layers }],
    ['blur', { radius: S.blur }],
  ],
  display: { tonemap: 'none', dither: 0 },
};
writeFileSync(join(piece, 'piece.json'), JSON.stringify(doc, null, 1) + '\n');
console.log('piece.json:', words.length, 'words,', layers.length, 'layers');
