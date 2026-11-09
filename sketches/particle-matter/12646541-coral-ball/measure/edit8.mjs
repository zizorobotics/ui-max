// Round 8: less ink (alpha), curlier and slightly bigger leaves.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.coral;
const fr = s.rules.find((r) => r.id === 'frill');
Object.assign(fr.rule.params, { warp: 0.55, amp: 1.0 });
const e = s.emitters[0];
e.color = [0.8, 0.62, 0.42, 0.25];
e.color2 = [0.7, 0.55, 0.38, 0.25];
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
