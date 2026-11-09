// Round 8: brighter first frames (the reference's luma), an evenly bright peeled crescent. node edit8.mjs <piece.json>
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.sparks;
for (const r of s.rules) {
  if (r.id === 'lit') r.level = { driver: 'keys', interp: 'linear', keys: [[0, 1.75], [0.1, 1.4], [0.25, 1.0], [0.45, 0.95], [0.55, 0.9], [0.7, 1.1], [1, 1.0]] };
  if (r.id === 'peel') r.rule.params.bright = 1.4;
}
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
