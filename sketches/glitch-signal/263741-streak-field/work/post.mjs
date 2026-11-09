// Edits ../piece.json in node (no byte-order mark): the finishing values and the band's dot size and count.
// usage: node sketches/glitch-signal/263741-streak-field/work/post.mjs <silver amount> <saturation> <band emit> <band size lo> <band size hi>
import { readFileSync, writeFileSync } from 'node:fs';

const path = 'sketches/glitch-signal/263741-streak-field/piece.json';
const doc = JSON.parse(readFileSync(path, 'utf8'));
const [silver, sat, emit, lo, hi] = process.argv.slice(2).map(Number);
for (const step of doc.post) {
  if (step[0] === 'silver') step[1].amount = silver;
  if (step[0] === 'grade') step[1].saturation = sat;
}
doc.systems.band.emit = emit;
doc.systems.band.emitters[0].sizeRange = [lo, hi];
writeFileSync(path, JSON.stringify(doc, null, 1));
console.log('silver', silver, 'saturation', sat, 'band', emit, [lo, hi]);
