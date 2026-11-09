// Round 7: curly leaves (the ridged noise read through a domain warp), darker crevices (less fill).
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const fr = d.systems.coral.rules.find((r) => r.id === 'frill');
Object.assign(fr.rule.params, { warp: 0.4, warpFreq: 1.3, fill: 0.15, freq: 1.4 });
const w0 = fr.rule.wgsl;
fr.rule.wgsl = w0
  .replace('var $sum = 0.0;', 'let $wv = vec3f(snoise3($pp * R.warpFreq + vec3f(5.1, 0.0, 0.0)), snoise3($pp * R.warpFreq + vec3f(0.0, 9.2, 0.0)), snoise3($pp * R.warpFreq + vec3f(0.0, 0.0, 3.7))); let $pw = $pp + $wv * R.warp; var $sum = 0.0;')
  .replace('let $nn = 1.0 - abs(snoise3($pp * $f));', 'let $nn = 1.0 - abs(snoise3($pw * $f));');
if (fr.rule.wgsl === w0 || !fr.rule.wgsl.includes('snoise3($pw * $f)')) throw new Error('wgsl edit did not apply');
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
