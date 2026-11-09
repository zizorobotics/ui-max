// Round 6: the lamp more in front, a faster ripple, fewer and more opaque grains so the leaf faces read solid.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.coral;
const fr = s.rules.find((r) => r.id === 'frill');
Object.assign(fr.rule.params, { speed: 0.15 });
s.shadow.light = [-0.7, 0.4, 0.6];
s.size = 0.7;
const e = s.emitters[0];
e.emit = 1600000;
e.color = [0.8, 0.62, 0.42, 0.3];
e.color2 = [0.7, 0.55, 0.38, 0.3];
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
