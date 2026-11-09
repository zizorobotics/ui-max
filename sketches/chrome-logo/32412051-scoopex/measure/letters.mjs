// Turn the one "logo" text3d into one text3d per letter (measure/letters.json from split.py): each letter's mask cropped
// round its own centre, so `rotate` tips it about itself; each its own lean read off the reference (which walls show).
// The foreshortening a tip adds is taken back by `scale` (the traced face is already as the picture shows it).
//   node sketches/chrome-logo/32412051-scoopex/measure/letters.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const D = 'sketches/chrome-logo/32412051-scoopex';
const doc = JSON.parse(readFileSync(`${D}/piece.json`, 'utf8'));
const L = JSON.parse(readFileSync(`${D}/measure/letters.json`, 'utf8'));
// [tip back (x: the top walls show), turn (y: + the left walls show, - the right)] per piece: S, C+o, O, P, E, X
const LEAN = [[24, 6], [24, -4], [16, 14], [20, -8], [24, -4], [26, -12]];
const NAMES = ['S', 'Co', 'O', 'P', 'E', 'X'];
const base = doc.systems.logo ?? doc.systems[`letter-${NAMES[0]}`];
const systems = {};
doc.images = {};
L.forEach((l, i) => {
  const [rx, ry] = LEAN[i];
  const id = `l${i}`;
  doc.images[id] = l.file;
  const s = JSON.parse(JSON.stringify(base));
  Object.assign(s, { mask: `@${id}`, size: l.size, position: l.position, rotate: [rx, ry, 0],
    scale: [+(1 / Math.cos(ry * Math.PI / 180)).toFixed(4), +(1 / Math.cos(rx * Math.PI / 180)).toFixed(4), 1] });
  systems[`letter-${NAMES[i]}`] = s;
});
doc.systems = systems;
writeFileSync(`${D}/piece.json`, JSON.stringify(doc, null, 1) + '\n');
console.log(Object.keys(systems).join(' '));
