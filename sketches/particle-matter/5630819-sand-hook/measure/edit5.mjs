// Round 5: the centre line and half-widths measured column by column and row by row (band.py), grains spread along it by
// area (a cumulative table, so the density stays even), the spray as few dim specks plus a fine haze close to the band.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.sand;
const px = [[60, 108, 15], [100, 111, 25], [150, 123, 45], [200, 128, 44], [250, 133, 50], [300, 129, 40], [345, 132, 35],
  [378, 160, 33], [398, 195, 28], [402, 230, 24], [408, 260, 18], [416, 285, 8]];
const k = 134.4, W = d.width / 2, H = d.height / 2;
const pts = px.map(([x, y, w]) => [(x - W) / k, -(y - H) / k, 0, w / k]);
// cumulative weight per point: segment length × mean half-width
const cdf = [0];
for (let i = 0; i < pts.length - 1; i++) {
  const [a, b] = [pts[i], pts[i + 1]];
  cdf.push(cdf[i] + Math.hypot(b[0] - a[0], b[1] - a[1]) * (a[3] + b[3]) / 2);
}
const tot = cdf[cdf.length - 1];
const cdfN = cdf.map((v) => Math.round((v / tot) * 1e5) / 1e5);
while (cdfN.length % 4) cdfN.push(1);
const e = s.emitters[0];
e.emit = 520000;
e.palette = [[0.55, 0.42, 0.26, 0.0], [0.55, 0.42, 0.26, 0.25], [0.66, 0.52, 0.34, 0.45], [0.44, 0.32, 0.19, 0.65]];
const hook = s.rules.find((r) => r.id === 'hook');
const P = hook.rule.params;
hook.rule.vec4s = ['pts'];
hook.rule.params = { pts: pts.flat().map((v) => Math.round(v * 1e4) / 1e4), cdf: cdfN, n: pts.length, edge: 0.5, depth: 0.6,
  spray: 0.06, reach: 0.3, bias: 0.6, speckA: 0.45, haze: 0.2, hazeReach: 0.12, hazeA: 0.12,
  fadeIn: 0.08, fadeFloor: 0.3, along: 0.4, across: 2.5, voff: P.voff, vlo: 0.0, vhi: 0.25, vfloor: 0.08 };
hook.rule.wgsl = [
  'let $n = u32(R.n); let $h = rand3(vec3u(p.seed, 17u, 5u)); let $h2 = rand3(vec3u(p.seed, 29u, 3u));',
  'var $i = 0u; for (var $k = 1u; $k < 15u; $k++) { if ($k < $n - 1u && $h.x > R.cdf[$k]) { $i = $k; } }',
  'let $c0 = R.cdf[$i]; let $c1 = R.cdf[$i + 1u]; let $t = clamp(($h.x - $c0) / max($c1 - $c0, 1e-6), 0.0, 1.0); let $s = f32($i) + $t;',
  'let $i0 = select($i - 1u, 0u, $i == 0u); let $i3 = min($i + 2u, $n - 1u);',
  'let $a = R.pts[$i0]; let $b = R.pts[$i]; let $c = R.pts[$i + 1u]; let $d = R.pts[$i3]; let $t2 = $t * $t; let $t3 = $t2 * $t;',
  'let $q = 0.5 * ((2.0 * $b) + (-$a + $c) * $t + (2.0 * $a - 5.0 * $b + 4.0 * $c - $d) * $t2 + (-$a + 3.0 * $b - 3.0 * $c + $d) * $t3);',
  'let $dq = 0.5 * ((-$a + $c) + 2.0 * (2.0 * $a - 5.0 * $b + 4.0 * $c - $d) * $t + 3.0 * (-$a + 3.0 * $b - 3.0 * $c + $d) * $t2);',
  'let $T = normalize($dq.xyz + vec3f(1e-6, 0.0, 0.0)); let $N = normalize(vec3f(-$T.y, $T.x, 0.0) + vec3f(0.0, 1e-6, 0.0)); let $B = cross($T, $N);',
  'let $ang = 6.2831853 * $h.z; var $off = vec2f(cos($ang), sin($ang)) * pow($h.y, R.edge); var $rad = $q.w;',
  'let $u = vec3f($s * R.along, $off.x * R.across, $off.y * R.across);',
  'var $alpha = p.color.a * mix(R.vfloor, 1.0, smoothstep(R.vlo, R.vhi, fbm3($u + R.voff, 3))) * mix(R.fadeFloor, 1.0, smoothstep(0.0, R.fadeIn, $h.x));',
  'let $dir = normalize(vec2f(cos(6.2831853 * $h2.z), sin(6.2831853 * $h2.z)) + vec2f(R.bias, 0.0));',
  'if ($h2.x < R.spray) { $off = $dir; $rad = $q.w + R.reach * -log(max($h2.y, 1e-6)); $alpha = R.speckA * (0.5 + 0.5 * fract($h2.x * 7919.0)); }',
  'else if ($h2.x < R.spray + R.haze) { $off = $dir; $rad = $q.w + R.hazeReach * -log(max($h2.y, 1e-6)); $alpha = R.hazeA; }',
  'p.color.a = $alpha; p.pos = $q.xyz + ($N * $off.x + $B * $off.y * R.depth) * $rad; p.vel = vec3f(0.0);',
].join(' ');
d.post = [['blur', { radius: 0.4 }]];
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok cdf', JSON.stringify(cdfN));
