// Write the name's letters as strokes `text` items, one per letter on the reference's monospace pitch (6 px letters,
// 1 px gaps, measured with pixelgrid.py), into piece.json's "pen" system.
//   node sketches/chrome-logo/32412198-shard-ring/measure/letters.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'sketches/chrome-logo/32412198-shard-ring/piece.json';
const doc = JSON.parse(readFileSync(F, 'utf8'));
const words = [{ text: 'UNDERGROUND', x0: 281, y0: 314, y1: 327 }, { text: 'LABEL', x0: 302, y0: 334, y1: 347 }];
const items = [];
let seed = 1;
for (const w of words) {
  [...w.text].forEach((ch, i) => {
    const x = w.x0 + 7 * i;
    items.push({ shape: 'text', text: ch, box: [x, w.y0, x + 6, w.y1], style: 'architect', pressure: 0, jitter: 0, seed: seed++ });
  });
}
doc.systems.pen.generate = items;
writeFileSync(F, JSON.stringify(doc, null, 1) + '\n');
console.log(items.length, 'letters');
