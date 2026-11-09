// Round 8: the spray kept near the image plane (thrown toward the camera, perspective drew it as a spike) and its random
// draw decorrelated from the band's (a hashed seed).
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const hook = d.systems.sand.rules.find((r) => r.id === 'hook');
hook.rule.params.sprayDepth = 0.15;
const w0 = hook.rule.wgsl;
hook.rule.wgsl = w0
  .replace('let $h2 = rand3(vec3u(p.seed, 29u, 3u));', 'let $h2 = rand3(vec3u(p.seed * 747796405u + 2891336453u, 29u, 3u)); var $dz = R.depth;')
  .replace('if ($h2.x < R.spray) { $off = $dir;', 'if ($h2.x < R.spray) { $off = $dir; $dz = R.sprayDepth;')
  .replace('else if ($h2.x < R.spray + R.haze) { $off = $dir;', 'else if ($h2.x < R.spray + R.haze) { $off = $dir; $dz = R.sprayDepth;')
  .replace('($N * $off.x + $B * $off.y * R.depth) * $rad', '($N * $off.x + $B * $off.y * $dz) * $rad');
if ((hook.rule.wgsl.match(/R\.sprayDepth/g) || []).length !== 2 || !hook.rule.wgsl.includes('$B * $off.y * $dz')) throw new Error('wgsl edit did not apply');
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
