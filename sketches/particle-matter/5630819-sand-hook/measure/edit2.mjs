// Round 2: grains you can see (fewer, more opaque, clumped by noise), spray thrown an absolute distance, brighter lamp.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.sand;
const e = s.emitters[0];
e.emit = 1600000;
e.palette = [[0.58, 0.36, 0.15, 0.0], [0.58, 0.36, 0.15, 0.15], [0.7, 0.48, 0.24, 0.35], [0.45, 0.28, 0.12, 0.5]];
e.paletteScale = 9;
const hook = s.rules.find((r) => r.id === 'hook');
hook.rule.params.sprayAlpha = 0.7;
hook.rule.params.reach = 0.35;
hook.rule.wgsl = hook.rule.wgsl.replace(
  'if ($h2.x < R.spray) { let $r = R.reach * -log(max($h2.y, 1e-6)); let $dir = normalize(vec2f(cos(6.2831853 * $h2.z), sin(6.2831853 * $h2.z)) + vec2f(R.bias, 0.0)); $off = $dir * (1.0 + $r); p.color.a *= R.sprayAlpha; } p.pos = $q.xyz + ($N * $off.x + $B * $off.y * R.depth) * $q.w;',
  'var $rad = $q.w; if ($h2.x < R.spray) { let $dir = normalize(vec2f(cos(6.2831853 * $h2.z), sin(6.2831853 * $h2.z)) + vec2f(R.bias, 0.0)); $off = $dir; $rad = $q.w + R.reach * -log(max($h2.y, 1e-6)); p.color.a *= R.sprayAlpha; } p.pos = $q.xyz + ($N * $off.x + $B * $off.y * R.depth) * $rad;');
if (!hook.rule.wgsl.includes('var $rad')) throw new Error('wgsl edit did not apply');
s.shadow.intensity = 2.0;
s.shadow.ambient = 0.08;
d.display.exposure = 1.5;
d.post = [];
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
