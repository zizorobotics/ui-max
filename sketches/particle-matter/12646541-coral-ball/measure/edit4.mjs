// Round 4: shorter, curlier leaves (higher frequency), crisper walls (less fill, thinner), more opaque grains, less light.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.coral;
const fr = s.rules.find((r) => r.id === 'frill');
Object.assign(fr.rule.params, { radius: 0.72, amp: 0.9, freq: 1.25, fill: 0.3, fillPow: 0.35, core: 0.1, thick: 0.015 });
const e = s.emitters[0];
e.emit = 2000000;
e.color = [0.8, 0.62, 0.42, 0.2];
e.color2 = [0.7, 0.55, 0.38, 0.2];
s.shadow.intensity = 0.85;
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
