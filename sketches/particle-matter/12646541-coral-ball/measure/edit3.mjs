// Round 3: a small core, taller and broader frills on a smaller base, more fill inside each leaf.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const fr = d.systems.coral.rules.find((r) => r.id === 'frill');
Object.assign(fr.rule.params, { radius: 0.7, amp: 1.1, freq: 0.8, fill: 0.6, fillPow: 0.5, core: 0.15 });
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
