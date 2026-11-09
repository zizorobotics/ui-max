// Round 2: a smaller ball with a solid core (so it shadows itself), broader frills, warmer, a stronger shadow.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.coral;
const fr = s.rules.find((r) => r.id === 'frill');
Object.assign(fr.rule.params, { radius: 0.8, amp: 0.6, freq: 1.0, fill: 0.5, fillPow: 0.7, thick: 0.03, core: 0.45 });
// a share of the grains fills the ball's volume under the frills (the solid core that casts the self-shadow)
const w0 = fr.rule.wgsl;
fr.rule.wgsl = w0.replace('let $r = R.radius * (1.0 + $lump + R.amp * $h) * (1.0 - R.thick * $v.z);',
  'var $r = R.radius * (1.0 + $lump + R.amp * $h) * (1.0 - R.thick * $v.z); if ($u.z < R.core) { $r = R.radius * (1.0 + $lump) * pow($v.z, 0.33); }');
if (fr.rule.wgsl === w0) throw new Error('wgsl edit did not apply');
s.emitters[0].color = [0.8, 0.62, 0.42, 0.12];
s.emitters[0].color2 = [0.7, 0.55, 0.38, 0.12];
s.shadow.absorb = 6;
s.shadow.intensity = 1.1;
d.display.exposure = 1.0;
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
