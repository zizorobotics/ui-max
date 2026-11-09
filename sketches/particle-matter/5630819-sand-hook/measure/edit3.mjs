// Round 3: a hazy start, veins along the path (density by a noise stretched along it), more and wider spray, streaks along the flight.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.sand;
const e = s.emitters[0];
e.emit = 1200000;
e.palette = [[0.58, 0.36, 0.15, 0.0], [0.58, 0.36, 0.15, 0.2], [0.7, 0.48, 0.24, 0.4], [0.45, 0.28, 0.12, 0.6]];
s.mode = 'streak';
s.streak = { shutter: 1, min: 1, max: 5 };
const hook = s.rules.find((r) => r.id === 'hook');
Object.assign(hook.rule.params, { spray: 0.5, reach: 0.5, sprayAlpha: 0.8, bias: 1.0, fadeIn: 0.25, fadeFloor: 0.25,
  along: 1.6, across: 1.2, voff: [3.1, 1.7, 5.3], vlo: -0.1, vhi: 0.3, vfloor: 0.1, speed: 1.0 });
const tail = ' p.pos = $q.xyz + ($N * $off.x + $B * $off.y * R.depth) * $rad;';
if (!hook.rule.wgsl.endsWith(tail)) throw new Error('unexpected wgsl tail');
hook.rule.wgsl = hook.rule.wgsl.slice(0, -tail.length) + tail +
  ' let $u = vec3f($s * R.along, $off.x * R.across, $off.y * R.across); let $m = fbm3($u + R.voff, 3);' +
  ' p.color.a *= mix(R.vfloor, 1.0, smoothstep(R.vlo, R.vhi, $m)) * mix(R.fadeFloor, 1.0, smoothstep(0.0, R.fadeIn, $h.x));' +
  ' p.vel = $T * R.speed;';
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
