// Round 4: the spray as few opaque specks (under one a pixel), a crisp band (a uniform disc section), veins along the path.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.sand;
const e = s.emitters[0];
e.emit = 450000;
e.palette = [[0.58, 0.4, 0.2, 0.0], [0.58, 0.4, 0.2, 0.25], [0.7, 0.5, 0.28, 0.45], [0.45, 0.3, 0.15, 0.65]];
delete s.mode;
delete s.streak;
s.size = 0.9;
const hook = s.rules.find((r) => r.id === 'hook');
const P = hook.rule.params;
hook.rule.params = { pts: P.pts, n: P.n, edge: 0.5, depth: 0.6, spray: 0.15, reach: 0.45, bias: 0.5, speckA: 0.7,
  fadeIn: 0.25, fadeFloor: 0.25, along: 0.4, across: 2.5, voff: [3.1, 1.7, 5.3], vlo: 0.0, vhi: 0.25, vfloor: 0.05 };
hook.rule.wgsl = [
  'let $n = u32(R.n); let $h = rand3(vec3u(p.seed, 17u, 5u)); let $h2 = rand3(vec3u(p.seed, 29u, 3u));',
  'let $s = $h.x * f32($n - 1u); let $i = min(u32(floor($s)), $n - 2u); let $t = $s - f32($i);',
  'let $i0 = select($i - 1u, 0u, $i == 0u); let $i3 = min($i + 2u, $n - 1u);',
  'let $a = R.pts[$i0]; let $b = R.pts[$i]; let $c = R.pts[$i + 1u]; let $d = R.pts[$i3]; let $t2 = $t * $t; let $t3 = $t2 * $t;',
  'let $q = 0.5 * ((2.0 * $b) + (-$a + $c) * $t + (2.0 * $a - 5.0 * $b + 4.0 * $c - $d) * $t2 + (-$a + 3.0 * $b - 3.0 * $c + $d) * $t3);',
  'let $dq = 0.5 * ((-$a + $c) + 2.0 * (2.0 * $a - 5.0 * $b + 4.0 * $c - $d) * $t + 3.0 * (-$a + 3.0 * $b - 3.0 * $c + $d) * $t2);',
  'let $T = normalize($dq.xyz + vec3f(1e-6, 0.0, 0.0)); let $N = normalize(vec3f(-$T.y, $T.x, 0.0) + vec3f(0.0, 1e-6, 0.0)); let $B = cross($T, $N);',
  'let $ang = 6.2831853 * $h.z; var $off = vec2f(cos($ang), sin($ang)) * pow($h.y, R.edge); var $rad = $q.w;',
  'let $u = vec3f($s * R.along, $off.x * R.across, $off.y * R.across);',
  'var $alpha = p.color.a * mix(R.vfloor, 1.0, smoothstep(R.vlo, R.vhi, fbm3($u + R.voff, 3))) * mix(R.fadeFloor, 1.0, smoothstep(0.0, R.fadeIn, $h.x));',
  'if ($h2.x < R.spray) { let $dir = normalize(vec2f(cos(6.2831853 * $h2.z), sin(6.2831853 * $h2.z)) + vec2f(R.bias, 0.0)); $off = $dir; $rad = $q.w + R.reach * -log(max($h2.y, 1e-6)); $alpha = R.speckA * (0.5 + 0.5 * fract($h2.x * 7919.0)); }',
  'p.color.a = $alpha; p.pos = $q.xyz + ($N * $off.x + $B * $off.y * R.depth) * $rad; p.vel = vec3f(0.0);',
].join(' ');
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
