// Round 6: less haze above the band (it lifted the band's top 45 px), a more even spray.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const hook = d.systems.sand.rules.find((r) => r.id === 'hook');
Object.assign(hook.rule.params, { haze: 0.08, hazeA: 0.08, hazeReach: 0.1, spray: 0.05, reach: 0.3, bias: 0.3, speckA: 0.45 });
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
