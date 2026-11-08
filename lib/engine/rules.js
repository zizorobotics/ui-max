// The particle behaviour vocabulary. A piece describes what its particles do as a list of rules,
//   rules: [{ rule: 'curl', scale: 1.3, strength: 1 }, { rule: 'drag', k: 0.4 }, { rule: 'colorOverLife', ... }]
// and the composer below turns the list into one WGSL update function: each rule contributes a
// snippet, its numbers live in a uniform array that is rewritten every frame (changing a value never
// recompiles a shader), and the order of the list is the order of execution.
//
// A rule has a phase:
//   emit      runs once when a particle is born, after the emitter placed it            (sees p, r: vec3f randoms)
//   update    runs every frame on every particle                                           (sees p, dt, life01, rnd)
//   neighbor  runs inside the neighbour loop: `pre` before it, `each` per neighbour, `post` after
//             (each sees o: the other particle, d: o.pos - p.pos, dist, n: normalised d, w: 1 - dist/radius)
//   death     runs when a particle dies                                                   (sees p)
//   post      runs every frame after the position is integrated: constraints on where a particle ends the
//             frame (bounds, collisions), so no step carries it through a wall               (sees p, dt, life01, rnd)
// Templates write `p.vel`, `p.pos`, ... directly (p is a local var), read their numbers as `R.name`
// (any vec size), name their own locals `$name` (made unique per instance), and reference piece
// resources with `{name}` placeholders bound from string params. `R.enabled` (1/0) gates every rule.
//
// A rule definition may also carry:
//   enums   { param: { name: number } }  strings a piece may write for a number (mode: 'force')
//   vec4s   [param]                      a list of vec4 (a palette): R.name[i] reads entry i whole
//   lib     WGSL helpers at module scope, shared by every instance (deduplicated)
//   fns     WGSL functions per instance, written like the body ($names, R.name)
//   build(spec)    → { params, wgsl, fns }: a rule whose code depends on its spec (morph: one term per shape)
//   prepare(spec)  → spec: friendly values to numbers, at build time and for every live change
// Values: '#hex' becomes linear RGB(A) for any array param; a number broadcasts over an array default; a short
// vector is padded from the default ([r, g, b] for an rgba colour). ps.rule(id, values) applies the same.
//
// Adding a rule = adding an entry here (plus a test). Pieces may also pass inline rules:
//   { rule: { phase: 'update', params: { k: 1 }, wgsl: 'p.vel.y += R.k * dt;' } }

import { hexToLinear } from './drivers.js';
import { checkLoops } from './guard.js';

// ---- WGSL helpers the rules below share ------------------------------------------------------------------
// the complete elliptic integrals K(m) and E(m) (parameter m = k²) by Hastings' polynomials (Abramowitz & Stegun
// 17.3.34 and 17.3.36, |error| < 3e-8), and the velocity of a vortex ring from Biot–Savart on a circular filament,
// with the core regularised (Rosenhead–Moore: |r − r'|² + a²), which keeps the field the curl of a potential, so it
// is divergence-free everywhere and finite in the core
export const VORTEX_RING_WGSL = /* wgsl */ `
fn ellip_ke(m: f32) -> vec2f {
  let m1 = max(1.0 - m, 1e-12); let l = -log(m1);
  let k = (((0.01451196212 * m1 + 0.03742563713) * m1 + 0.03590092383) * m1 + 0.09666344259) * m1 + 1.38629436112
        + ((((0.00441787012 * m1 + 0.03328355346) * m1 + 0.06880248576) * m1 + 0.12498593597) * m1 + 0.5) * l;
  let e = (((0.01736506451 * m1 + 0.04757383546) * m1 + 0.06260601220) * m1 + 0.44325141463) * m1 + 1.0
        + (((0.00526449639 * m1 + 0.04069697526) * m1 + 0.09200180037) * m1 + 0.24998368310) * m1 * l;
  return vec2f(k, e);
}
// q relative to the ring's centre, ax the unit axis, R the ring radius, a the core radius, G the circulation:
// positive G carries fluid through the ring along +ax and back round the outside
fn vortex_ring_vel(q: vec3f, ax: vec3f, R: f32, a: f32, G: f32) -> vec3f {
  let z = dot(q, ax);
  let radial = q - ax * z;
  let rho = length(radial);
  let er = select(vec3f(0.0), radial / max(rho, 1e-12), rho > 1e-9);
  let a2 = a * a;
  let A = (rho + R) * (rho + R) + z * z + a2;
  let B = (rho - R) * (rho - R) + z * z + a2;
  let ke = ellip_ke(4.0 * rho * R / A);
  let s = G / (TAU * sqrt(A));
  let uz = s * (ke.x + (R * R - rho * rho - z * z - a2) / B * ke.y);
  let ur = s * z / max(rho, 1e-4 * R) * (-ke.x + (R * R + rho * rho + z * z + a2) / B * ke.y);
  return ax * uz + er * ur;
}
`;

// signed distance to one packed shape: a = (kind, d0, d1, d2), b = (offset xyz, d3)
//   0 sphere (radius) · 1 box (half extents, rounding in b.w) · 2 torus (ring radius, tube) round y ·
//   3 capsule (radius, half length along y) · 4 cylinder (radius, half height) · 5 ellipsoid (radii)
export const MORPH_WGSL = /* wgsl */ `
fn morph_sd(a: vec4f, b: vec4f, q_in: vec3f) -> f32 {
  let q = q_in - b.xyz;
  let k = u32(a.x + 0.5);
  if (k == 0u) { return length(q) - a.y; }
  if (k == 1u) { let d = abs(q) - max(a.yzw - vec3f(b.w), vec3f(0.0)); return length(max(d, vec3f(0.0))) + min(max(d.x, max(d.y, d.z)), 0.0) - b.w; }
  if (k == 2u) { return length(vec2f(length(q.xz) - a.y, q.y)) - a.z; }
  if (k == 3u) { return length(vec3f(q.x, q.y - clamp(q.y, -a.z, a.z), q.z)) - a.y; }
  if (k == 4u) { let d = vec2f(length(q.xz) - a.y, abs(q.y) - a.z); return min(max(d.x, d.y), 0.0) + length(max(d, vec2f(0.0))); }
  let r = max(a.yzw, vec3f(1e-4)); let k0 = length(q / r); let k1 = length(q / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-9);
}
`;
export const SDF_KINDS = { sphere: 0, box: 1, torus: 2, capsule: 3, cylinder: 4, ellipsoid: 5 };

// a morph shape as data → two vec4s (see MORPH_WGSL); sizes are full edge lengths like an emitter's `extent`
function packShape(s, i) {
  const where = `rule morph: shapes[${i}]`;
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error(`${where} must be an object like { "sdf": "box", "size": [1, 1, 1] }, got ${JSON.stringify(s)}`);
  const name = s.sdf ?? s.shape ?? 'sphere';
  const kind = SDF_KINDS[name];
  if (kind == null) throw new Error(`${where}: unknown sdf "${name}" (known: ${Object.keys(SDF_KINDS).join(', ')})`);
  const v3 = (v, d) => { const x = v ?? d; return Array.isArray(x) ? [+x[0], +(x[1] ?? x[0]), +(x[2] ?? x[0])] : [+x, +x, +x]; };
  const off = v3(s.offset, 0);
  const radius = +(s.radius ?? 0.5);
  if (kind === 0) return [[0, radius, 0, 0], [...off, 0]];
  if (kind === 1) { const sz = v3(s.size, radius * 2); return [[1, sz[0] / 2, sz[1] / 2, sz[2] / 2], [...off, +(s.round ?? 0)]]; }
  if (kind === 2) return [[2, radius, +(s.tube ?? radius * 0.3), 0], [...off, 0]];
  if (kind === 3) return [[3, +(s.radius ?? 0.2), +(s.height ?? 1) / 2, 0], [...off, 0]];
  if (kind === 4) return [[4, radius, +(s.height ?? 1) / 2, 0], [...off, 0]];
  const sz = v3(s.size, radius * 2); return [[5, sz[0] / 2, sz[1] / 2, sz[2] / 2], [...off, 0]];
}
const MORPH_DEFAULTS = { blend: 0, center: [0, 0, 0], axis: [0, 1, 0], angle: 0, band: [-0.05, 0], strength: 4, damping: 2 };
function buildMorph(spec) {
  const n = Math.min(4, Math.max(1, Array.isArray(spec.shapes) ? spec.shapes.length : 1));
  const params = { ...MORPH_DEFAULTS };
  for (let i = 0; i < n; i++) { params[`s${i}a`] = [0, 0.5, 0, 0]; params[`s${i}b`] = [0, 0, 0, 0]; }
  const terms = Array.from({ length: n }, (_, i) => `  { let w = max(0.0, 1.0 - abs(b - ${i}.0)); if (w > 0.0) { d += w * morph_sd(R.s${i}a, R.s${i}b, q); } }`).join('\n');
  return {
    params, shapeCount: n,
    // the blended signed distance: tent weights over the shape list, so blend 1.5 is halfway from shape 1 to shape 2
    fns: `fn $field(q: vec3f, b: f32) -> f32 {\n  var d = 0.0;\n${terms}\n  return d;\n}`,
    // into the shape's frame, distance and gradient from four taps (a tetrahedron), then an exponential step into the band
    wgsl: `let $b = clamp(R.blend, 0.0, ${n - 1}.0);
    let $ax = normalize(R.axis + vec3f(0.0, 1e-7, 0.0)); let $ang = R.angle * 0.017453292519943295;
    let $q = rotate_axis(p.pos - R.center, $ax, -$ang);
    let $f0 = $field($q + vec3f(0.001, -0.001, -0.001), $b); let $f1 = $field($q + vec3f(-0.001, -0.001, 0.001), $b);
    let $f2 = $field($q + vec3f(-0.001, 0.001, -0.001), $b); let $f3 = $field($q + vec3f(0.001, 0.001, 0.001), $b);
    let $d = 0.25 * ($f0 + $f1 + $f2 + $f3);
    let $g = vec3f($f0 - $f1 - $f2 + $f3, -$f0 - $f1 + $f2 + $f3, -$f0 + $f1 - $f2 + $f3);
    let $gl = length($g);
    let $off = $d - clamp($d, R.band.x, R.band.y);
    if ($gl > 1e-12 && $off != 0.0) {
      let $n = rotate_axis($g / $gl, $ax, $ang);
      p.pos -= $n * $off * (1.0 - exp(-R.strength * dt));
      let $away = dot(p.vel, $n) * sign($off);
      if ($away > 0.0) { p.vel -= $n * sign($off) * $away * (1.0 - exp(-R.damping * dt)); }
    }`,
  };
}
function prepareMorph(spec) {
  if (spec.shapes == null) return spec;
  const s = { ...spec };
  if (!Array.isArray(s.shapes) || s.shapes.length < 1 || s.shapes.length > 4) throw new Error(`rule morph: shapes must be a list of 1 to 4 shapes, got ${JSON.stringify(s.shapes)}`);
  s.shapes.forEach((sh, i) => { const [a, b] = packShape(sh, i); s[`s${i}a`] = a; s[`s${i}b`] = b; });
  delete s.shapes;
  return s;
}

export const RULES = {
  // ---- forces and flow -------------------------------------------------------------------------
  gravity: { phase: 'update', doc: 'constant acceleration', params: { g: [0, -9.8, 0] }, wgsl: `p.vel += R.g * dt;` },
  drag: { phase: 'update', doc: 'exponential velocity decay; k per second', params: { k: 0.5 }, wgsl: `p.vel *= exp(-R.k * dt);` },
  wind: { phase: 'update', doc: 'a direction with optional gusts from noise', params: { dir: [1, 0, 0], strength: 1, gust: 0, scale: 1, speed: 0.3 },
    wgsl: `p.vel += R.dir * (R.strength + R.gust * snoise3(p.pos * R.scale + vec3f(0.0, 0.0, F.time * R.speed))) * dt;` },
  curl: { phase: 'update', doc: 'divergence-free noise flow as a force (swirling smoke, ink)', params: { scale: 1, strength: 1, speed: 0, eps: 0.02, offset: [0, 0, 0] },
    wgsl: `p.vel += curl3(p.pos * R.scale + R.offset + vec3f(0.0, 0.0, F.time * R.speed), R.eps) * R.strength * dt;` },
  curlFlow: { phase: 'update', doc: 'steer towards a curl-noise velocity field (mix per frame); the particle-field look', params: { scale: 1, strength: 1, speed: 0, eps: 0.02, mix: 0.08, offset: [0, 0, 0] },
    wgsl: `let $c = curl3(p.pos * R.scale + R.offset + vec3f(0.0, 0.0, F.time * R.speed), R.eps) * R.strength; p.vel = mix(p.vel, $c, R.mix);` },
  vortexRing: { phase: 'update', doc: 'a smoke ring\'s flow (Biot–Savart, divergence-free): through the ring along +axis, back round the outside, swirling about the core; radius = ring, core = core radius, strength = swirl speed about the core (the ring\'s own drift adds inside it and takes away outside; negative reverses); mode flow carries the particles, force accelerates them',
    params: { center: [0, 0, 0], axis: [0, 1, 0], radius: 0.5, core: 0.1, strength: 1, mode: 0 },
    enums: { mode: { flow: 0, force: 1 } }, lib: VORTEX_RING_WGSL,
    // circulation from the swirl speed: near the core the ring is a Rosenhead vortex, v_max = Γ / (4π a) at distance a.
    // Flow moves the position by two RK4 substeps (unrolled): at 12 fps the core turns dust by over a radian a frame,
    // where an Euler step flings it out and a midpoint step still gains; RK4 stays on the orbit up to ~2.8 rad a substep
    wgsl: `let $a = max(R.core, 1e-4); let $ax = normalize(R.axis); let $G = 4.0 * PI * $a * R.strength;
    if (R.mode < 0.5) {
      let $h = 0.5 * dt; var $q = p.pos - R.center;
      var $k1 = vortex_ring_vel($q, $ax, R.radius, $a, $G); var $k2 = vortex_ring_vel($q + $k1 * (0.5 * $h), $ax, R.radius, $a, $G);
      var $k3 = vortex_ring_vel($q + $k2 * (0.5 * $h), $ax, R.radius, $a, $G); var $k4 = vortex_ring_vel($q + $k3 * $h, $ax, R.radius, $a, $G);
      $q += ($k1 + 2.0 * $k2 + 2.0 * $k3 + $k4) * ($h / 6.0);
      $k1 = vortex_ring_vel($q, $ax, R.radius, $a, $G); $k2 = vortex_ring_vel($q + $k1 * (0.5 * $h), $ax, R.radius, $a, $G);
      $k3 = vortex_ring_vel($q + $k2 * (0.5 * $h), $ax, R.radius, $a, $G); $k4 = vortex_ring_vel($q + $k3 * $h, $ax, R.radius, $a, $G);
      $q += ($k1 + 2.0 * $k2 + 2.0 * $k3 + $k4) * ($h / 6.0);
      p.pos = R.center + $q;
    } else { p.vel += vortex_ring_vel(p.pos - R.center, $ax, R.radius, $a, $G) * dt; }` },
  turbulence: { phase: 'update', doc: 'random kicks from three noise fields', params: { strength: 1, scale: 2, speed: 0.5 },
    wgsl: `let $q = p.pos * R.scale + vec3f(F.time * R.speed); p.vel += vec3f(snoise3($q), snoise3($q + vec3f(31.7, 0.0, 0.0)), snoise3($q + vec3f(0.0, 57.3, 0.0))) * R.strength * dt;` },
  jitter: { phase: 'update', doc: 'per-particle random walk (hash noise, deterministic)', params: { strength: 0.1 },
    wgsl: `p.vel += (rnd - 0.5) * 2.0 * R.strength * dt;` },
  attract: { phase: 'update', doc: 'pull towards a point inside radius; negative strength repels', params: { point: [0, 0, 0], strength: 1, radius: 10, falloff: 1, minDist: 0.05 },
    wgsl: `let $d = R.point - p.pos; let $r = max(length($d), R.minDist); if ($r < R.radius) { p.vel += $d / $r * R.strength * pow(1.0 - $r / R.radius, R.falloff) * dt; }` },
  repel: { phase: 'update', doc: 'push away from a point inside radius', params: { point: [0, 0, 0], strength: 1, radius: 2, falloff: 1, minDist: 0.05 },
    wgsl: `let $d = p.pos - R.point; let $r = max(length($d), R.minDist); if ($r < R.radius) { p.vel += $d / $r * R.strength * pow(1.0 - $r / R.radius, R.falloff) * dt; }` },
  gravityWell: { phase: 'update', doc: 'inverse-square attraction with softening (orbits, galaxies)', params: { point: [0, 0, 0], mass: 1, soften: 0.1 },
    wgsl: `let $d = R.point - p.pos; let $r2 = dot($d, $d) + R.soften * R.soften; p.vel += $d * R.mass / ($r2 * sqrt($r2)) * dt;` },
  vortex: { phase: 'update', doc: 'tangential force around an axis through a point, with inward pull', params: { point: [0, 0, 0], axis: [0, 1, 0], strength: 1, radius: 10, pull: 0 },
    wgsl: `let $a = normalize(R.axis); let $d = p.pos - R.point; let $rad = $d - $a * dot($d, $a); let $r = length($rad); if ($r < R.radius && $r > 1e-4) { let $w = 1.0 - $r / R.radius; p.vel += cross($a, $rad / $r) * R.strength * $w * dt - $rad / $r * R.pull * $w * dt; }` },
  orbit: { phase: 'update', doc: 'keep circling a point: centripetal pull plus tangential drive', params: { point: [0, 0, 0], axis: [0, 1, 0], speed: 1, stiffness: 2 },
    wgsl: `let $a = normalize(R.axis); let $d = p.pos - R.point; let $rad = $d - $a * dot($d, $a); let $r = max(length($rad), 1e-4); let $t = cross($a, $rad / $r); p.vel += ($t * R.speed - p.vel) * R.stiffness * dt;` },
  springHome: { phase: 'update', doc: 'spring back to the birth position stored in aux.xyz (emitters store it)', params: { stiffness: 4, damping: 1 },
    wgsl: `p.vel += (p.aux.xyz - p.pos) * R.stiffness * dt - p.vel * R.damping * dt;` },
  spring: { phase: 'update', doc: 'spring towards a fixed anchor', params: { anchor: [0, 0, 0], stiffness: 4, damping: 1 },
    wgsl: `p.vel += (R.anchor - p.pos) * R.stiffness * dt - p.vel * R.damping * dt;` },
  contain: { phase: 'update', doc: 'a soft wall: past radius (an ellipsoid with scale) particles are pushed back, stiffness per unit past it, and their outward speed damped; inside nothing changes (attract and spring squeeze a cloud, sphereCollide is a hard wall)',
    params: { center: [0, 0, 0], radius: 1, scale: [1, 1, 1], stiffness: 20, damping: 4 },
    wgsl: `let $q = (p.pos - R.center) / R.scale; let $r = length($q);
    if ($r > R.radius) {
      let $g = ($q / $r) / R.scale; let $gl = max(length($g), 1e-6); let $n = $g / $gl;
      let $vn = max(dot(p.vel, $n), 0.0);
      p.vel -= $n * (($r - R.radius) / $gl * R.stiffness * dt + $vn * (1.0 - exp(-R.damping * dt)));
    }` },
  limitSpeed: { phase: 'update', doc: 'clamp speed', params: { max: 2, min: 0 },
    wgsl: `let $s = length(p.vel); if ($s > R.max) { p.vel *= R.max / $s; } else if ($s < R.min && $s > 1e-6) { p.vel *= R.min / $s; }` },
  noiseDisplace: { phase: 'update', doc: 'move the position itself through noise (wobble, paper grain)', params: { strength: 0.1, scale: 3, speed: 0.5 },
    wgsl: `let $q = p.pos * R.scale + vec3f(F.time * R.speed); p.pos += vec3f(snoise3($q), snoise3($q + 19.1), snoise3($q + 41.7)) * R.strength * dt;` },
  flowField2D: { phase: 'update', doc: 'steer by a 2D velocity texture (a fluid or flowField) mapped over a box: {tex} is the resource name', params: { tex: 'flow', min: [-1, -1, 0], max: [1, 1, 0], strength: 1, mix: 1 },
    wgsl: `let $uv = (p.pos.xy - R.min.xy) / (R.max.xy - R.min.xy); let $v = textureSampleLevel({tex}, linear, vec2f($uv.x, 1.0 - $uv.y), 0.0).xy * R.strength; p.vel = mix(p.vel, vec3f($v, 0.0), R.mix);` },
  imageForce2D: { phase: 'update', doc: 'climb (or descend) the brightness of a 2D texture: chemotaxis / halftone attractors', params: { tex: 'img', min: [-1, -1, 0], max: [1, 1, 0], strength: 1, step: 0.01 },
    wgsl: `let $uv = (p.pos.xy - R.min.xy) / (R.max.xy - R.min.xy); let $u = vec2f($uv.x, 1.0 - $uv.y); let $e = vec2f(R.step, 0.0);
    let $gx = luma(textureSampleLevel({tex}, linear, $u + $e, 0.0).rgb) - luma(textureSampleLevel({tex}, linear, $u - $e, 0.0).rgb);
    let $gy = luma(textureSampleLevel({tex}, linear, $u + $e.yx, 0.0).rgb) - luma(textureSampleLevel({tex}, linear, $u - $e.yx, 0.0).rgb);
    p.vel += vec3f($gx, -$gy, 0.0) * R.strength * dt;` },
  physarum: { phase: 'update', doc: 'slime-mould agent: three sensors read a trail texture ahead, the agent turns to the strongest and moves; deposit by drawing the particles into the trail', params: { tex: 'trail', min: [-1, -1, 0], max: [1, 1, 0], sensorAngle: 0.5, sensorDist: 0.05, turn: 2, speed: 0.5, jitter: 0.2 },
    wgsl: `var $h = select(normalize(p.vel.xy), vec2f(1.0, 0.0), length(p.vel.xy) < 1e-6);
    let $ext = R.max.xy - R.min.xy;
    let $pl = p.pos.xy + rot2($h, R.sensorAngle) * R.sensorDist; let $pc = p.pos.xy + $h * R.sensorDist; let $pr = p.pos.xy + rot2($h, -R.sensorAngle) * R.sensorDist;
    let $sl = luma(textureSampleLevel({tex}, linear, vec2f(($pl.x - R.min.x) / $ext.x, 1.0 - ($pl.y - R.min.y) / $ext.y), 0.0).rgb);
    let $sc = luma(textureSampleLevel({tex}, linear, vec2f(($pc.x - R.min.x) / $ext.x, 1.0 - ($pc.y - R.min.y) / $ext.y), 0.0).rgb);
    let $sr = luma(textureSampleLevel({tex}, linear, vec2f(($pr.x - R.min.x) / $ext.x, 1.0 - ($pr.y - R.min.y) / $ext.y), 0.0).rgb);
    var $turn = 0.0;
    if ($sc > $sl && $sc > $sr) { $turn = 0.0; }
    else if ($sl > $sr) { $turn = R.turn; } else if ($sr > $sl) { $turn = -R.turn; }
    else { $turn = (rnd.x - 0.5) * 2.0 * R.turn; }
    $turn += (rnd.y - 0.5) * R.jitter;
    $h = rot2($h, $turn * dt);
    p.vel = vec3f($h * R.speed, 0.0);` },
  sdfCollide: { phase: 'post', doc: 'collide with a baked 3D distance texture {tex} over its bounds; bounce 0..1', params: { tex: 'sdf', min: [-1, -1, -1], max: [1, 1, 1], bounce: 0.3, skin: 0.01 },
    wgsl: `let $uv = (p.pos - R.min) / (R.max - R.min); if (all($uv > vec3f(0.0)) && all($uv < vec3f(1.0))) {
      let $d = textureSampleLevel({tex}, linear, $uv, 0.0).x - R.skin;
      if ($d < 0.0) { let $e = vec3f(0.01, 0.0, 0.0); let $ext = R.max - R.min;
        let $n = normalize(vec3f(textureSampleLevel({tex}, linear, $uv + $e.xyy / $ext, 0.0).x - textureSampleLevel({tex}, linear, $uv - $e.xyy / $ext, 0.0).x,
          textureSampleLevel({tex}, linear, $uv + $e.yxy / $ext, 0.0).x - textureSampleLevel({tex}, linear, $uv - $e.yxy / $ext, 0.0).x,
          textureSampleLevel({tex}, linear, $uv + $e.yyx / $ext, 0.0).x - textureSampleLevel({tex}, linear, $uv - $e.yyx / $ext, 0.0).x) + vec3f(1e-6));
        p.pos -= $n * $d; let $vn = dot(p.vel, $n); if ($vn < 0.0) { p.vel = p.vel - $n * $vn * (1.0 + R.bounce); } } }` },
  sdfAttract: { phase: 'update', doc: 'descend the distance of a baked 3D texture {tex}: particles gather on a surface', params: { tex: 'sdf', min: [-1, -1, -1], max: [1, 1, 1], strength: 2, target: 0 },
    wgsl: `let $uv = (p.pos - R.min) / (R.max - R.min); if (all($uv > vec3f(0.0)) && all($uv < vec3f(1.0))) {
      let $ext = R.max - R.min; let $e = vec3f(0.01, 0.0, 0.0);
      let $d = textureSampleLevel({tex}, linear, $uv, 0.0).x - R.target;
      let $g = vec3f(textureSampleLevel({tex}, linear, $uv + $e.xyy / $ext, 0.0).x - textureSampleLevel({tex}, linear, $uv - $e.xyy / $ext, 0.0).x,
        textureSampleLevel({tex}, linear, $uv + $e.yxy / $ext, 0.0).x - textureSampleLevel({tex}, linear, $uv - $e.yxy / $ext, 0.0).x,
        textureSampleLevel({tex}, linear, $uv + $e.yyx / $ext, 0.0).x - textureSampleLevel({tex}, linear, $uv - $e.yyx / $ext, 0.0).x);
      p.vel -= normalize($g + vec3f(1e-6)) * $d * R.strength * dt; }` },
  morph: { phase: 'post', doc: 'pull particles onto a shape, or along a list of shapes as blend runs 0..n-1 (drive it): shapes [{ sdf: sphere | box | torus | capsule | cylinder | ellipsoid, radius, size (full edges), tube, height, round, offset }], band [lo, hi] the signed distance they settle in ([-0.05, 0] a skin, [-9, 0] the whole volume), strength per second, damping of the speed away from the band, axis + angle (degrees) turn the shape, center moves it',
    params: { shapes: [{ sdf: 'sphere', radius: 0.5 }], ...MORPH_DEFAULTS }, lib: MORPH_WGSL, build: buildMorph, prepare: prepareMorph },

  // ---- bounds and collisions ---------------------------------------------------------------------
  bounds: { phase: 'post', doc: 'a box: mode 0 kills outside, 1 wraps around, 2 bounces', params: { min: [-1, -1, -1], max: [1, 1, 1], mode: 1, bounce: 0.5 },
    enums: { mode: { kill: 0, wrap: 1, bounce: 2 } },
    wgsl: `if (R.mode < 0.5) { if (any(p.pos < R.min) || any(p.pos > R.max)) { p.life = 0.0; } }
    else if (R.mode < 1.5) { let $ext = R.max - R.min; p.pos = R.min + ((p.pos - R.min) % $ext + $ext) % $ext; }
    else { if (p.pos.x < R.min.x) { p.pos.x = R.min.x; p.vel.x = abs(p.vel.x) * R.bounce; } if (p.pos.x > R.max.x) { p.pos.x = R.max.x; p.vel.x = -abs(p.vel.x) * R.bounce; }
      if (p.pos.y < R.min.y) { p.pos.y = R.min.y; p.vel.y = abs(p.vel.y) * R.bounce; } if (p.pos.y > R.max.y) { p.pos.y = R.max.y; p.vel.y = -abs(p.vel.y) * R.bounce; }
      if (p.pos.z < R.min.z) { p.pos.z = R.min.z; p.vel.z = abs(p.vel.z) * R.bounce; } if (p.pos.z > R.max.z) { p.pos.z = R.max.z; p.vel.z = -abs(p.vel.z) * R.bounce; } }` },
  planeCollide: { phase: 'post', doc: 'a floor or wall: point + normal; bounce and friction', params: { point: [0, 0, 0], normal: [0, 1, 0], bounce: 0.4, friction: 0.1 },
    wgsl: `let $n = normalize(R.normal); let $h = dot(p.pos - R.point, $n); if ($h < 0.0) { p.pos -= $n * $h; let $vn = dot(p.vel, $n); if ($vn < 0.0) { p.vel = (p.vel - $n * $vn) * (1.0 - R.friction) - $n * $vn * R.bounce; } }` },
  sphereCollide: { phase: 'post', doc: 'stay outside (inside: 1 → stay inside) a sphere', params: { center: [0, 0, 0], radius: 1, bounce: 0.4, inside: 0 },
    wgsl: `let $d = p.pos - R.center; let $r = max(length($d), 1e-5); let $n = $d / $r;
    if (R.inside < 0.5 && $r < R.radius) { p.pos = R.center + $n * R.radius; let $vn = dot(p.vel, $n); if ($vn < 0.0) { p.vel -= $n * $vn * (1.0 + R.bounce); } }
    if (R.inside > 0.5 && $r > R.radius) { p.pos = R.center + $n * R.radius; let $vn = dot(p.vel, $n); if ($vn > 0.0) { p.vel -= $n * $vn * (1.0 + R.bounce); } }` },

  // ---- life, look -----------------------------------------------------------------------------------
  colorOverLife: { phase: 'update', doc: 'colour from birth to death (linear light)', params: { from: [1, 1, 1, 1], to: [0, 0, 0, 1], curve: 1 },
    wgsl: `p.color = mix(R.from, R.to, pow(life01, R.curve));` },
  colorRamp: { phase: 'update', doc: 'three-stop colour ramp over life', params: { a: [1, 0.9, 0.6, 1], b: [1, 0.3, 0.1, 1], c: [0.1, 0.0, 0.0, 1], mid: 0.5 },
    wgsl: `p.color = select(mix(R.b, R.c, (life01 - R.mid) / max(1.0 - R.mid, 1e-4)), mix(R.a, R.b, life01 / max(R.mid, 1e-4)), life01 < R.mid);` },
  colorBySpeed: { phase: 'update', doc: 'colour by speed between two colours', params: { min: 0, max: 2, slow: [0.2, 0.3, 1, 1], fast: [1, 0.9, 0.5, 1] },
    wgsl: `p.color = mix(R.slow, R.fast, saturate((length(p.vel) - R.min) / max(R.max - R.min, 1e-4)));` },
  sizeOverLife: { phase: 'update', doc: 'sprite size multiplier (misc.y) over life', params: { from: 1, to: 0, curve: 1 },
    wgsl: `p.misc.y = mix(R.from, R.to, pow(life01, R.curve));` },
  fadeInOut: { phase: 'update', doc: 'brightness envelope (aux.w): fade in over `in` of life, out over `out`', params: { in: 0.1, out: 0.3 },
    wgsl: `p.aux.w = smoothstep(0.0, max(R.in, 1e-4), life01) * smoothstep(1.0, 1.0 - max(R.out, 1e-4), life01);` },
  brightness: { phase: 'update', doc: 'sets aux.w, the brightness (1 = full), to a constant', params: { value: 1 }, wgsl: `p.aux.w = R.value;` },
  flicker: { phase: 'update', doc: 'per-particle brightness flicker (candles, sparks)', params: { amount: 0.5, speed: 20 },
    wgsl: `p.aux.w *= 1.0 - R.amount * (0.5 + 0.5 * sin(F.time * R.speed + f32(p.seed & 1023u)));` },
  kill: { phase: 'update', doc: 'kill when a WGSL condition over p holds, e.g. "p.pos.y < 0.0"', params: { when: 'false' }, wgsl: `if ({when}) { p.life = 0.0; }` },
  age: { phase: 'update', doc: 'speed up or slow down ageing (negative freezes)', params: { rate: 1 }, wgsl: `p.age += dt * (R.rate - 1.0);` },
  custom: { phase: 'update', doc: 'inline WGSL over p (p.pos, p.vel, p.color, p.misc, p.aux, dt, life01, rnd, F, U)', params: { code: '' }, wgsl: `{code}` },

  // ---- emit-phase (at birth) ------------------------------------------------------------------------
  jitterBirth: { phase: 'emit', doc: 'scatter the birth position', params: { amount: 0.1 }, wgsl: `p.pos += (r - 0.5) * 2.0 * R.amount;` },
  storeHome: { phase: 'emit', doc: 'remember the birth position in aux.xyz (for springHome)', params: {}, wgsl: `p.aux = vec4f(p.pos, p.aux.w);` },
  birthColor: { phase: 'emit', doc: 'random colour between two colours at birth', params: { a: [1, 1, 1, 1], b: [1, 0.5, 0.2, 1] }, wgsl: `p.color = mix(R.a, R.b, r.z);` },

  // ---- neighbour rules (need a grid: the system gets one when any is present) ----------------------
  separate: { phase: 'neighbor', doc: 'boids separation: push away from close neighbours', params: { radius: 0.2, strength: 2 },
    pre: `var $acc = vec3f(0.0); var $n = 0.0;`, each: `$acc -= n * w; $n += 1.0;`, post: `if ($n > 0.0) { p.vel += $acc / $n * R.strength * dt; }` },
  align: { phase: 'neighbor', doc: 'boids alignment: match neighbours\' velocity', params: { radius: 0.4, strength: 1 },
    pre: `var $acc = vec3f(0.0); var $n = 0.0;`, each: `$acc += o.vel; $n += 1.0;`, post: `if ($n > 0.0) { p.vel += ($acc / $n - p.vel) * R.strength * dt; }` },
  cohere: { phase: 'neighbor', doc: 'boids cohesion: move towards the local centre', params: { radius: 0.4, strength: 1 },
    pre: `var $acc = vec3f(0.0); var $n = 0.0;`, each: `$acc += o.pos; $n += 1.0;`, post: `if ($n > 0.0) { p.vel += ($acc / $n - p.pos) * R.strength * dt; }` },
  interact: { phase: 'neighbor', doc: 'species interaction matrix: m[kind_self * K + kind_other] > 0 attracts, < 0 repels (particle life, chasing, conversion looks)', params: { radius: 0.3, strength: 1, K: 1, m: new Array(64).fill(0) },
    pre: `var $acc = vec3f(0.0);`, each: `let $s = R.m[p.kind * u32(R.K) + o.kind]; $acc += n * $s * w;`, post: `p.vel += $acc * R.strength * dt;` },
  collideParticles: { phase: 'neighbor', doc: 'particles as soft spheres of diameter radius: pushed apart, velocities exchanged along the normal', params: { radius: 0.05, stiffness: 1 },
    pre: `var $push = vec3f(0.0);`, each: `$push -= n * (R.radius - dist) * 0.5;`, post: `p.pos += $push * R.stiffness; p.vel += $push * R.stiffness / max(dt, 1e-4) * 0.5;` },
  density: { phase: 'neighbor', doc: 'count neighbours into aux.z (shade by crowding)', params: { radius: 0.2 },
    pre: `var $n = 0.0;`, each: `$n += 1.0;`, post: `p.aux.z = $n;` },

  // ---- death ---------------------------------------------------------------------------------------
  spawnOnDeath: { phase: 'death', doc: 'when a particle dies, emit children (kind by name; speed/life/size ranges; inherit = parent velocity share; color 0 = inherit, 1 = use color)', params: { count: 4, kind: 'self', speed: [0.1, 0.5], life: [0.5, 1.5], size: [0.5, 1], inherit: 0.5, useColor: 0, color: [1, 1, 1, 1], spread: 1 },
    wgsl: `` },
};

// ---- values: what a piece writes → the numbers a uniform slot holds -------------------------------------
const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i;
// one param value, shaped like its default: enum names → numbers, '#hex' → linear colour, a number broadcast over an
// array default, a short vector padded from the default, a vec4 list flattened (and padded) to the default's length
function shapeValue(def, pname, v, dflt, where) {
  const en = def.enums?.[pname];
  if (en && typeof v === 'string') {
    if (!(v in en)) throw new Error(`${where}: ${pname} must be one of ${Object.keys(en).join(', ')} (or a number), got "${v}"`);
    return en[v];
  }
  if (def.vec4s?.includes(pname)) {
    if (!Array.isArray(v)) throw new Error(`${where}: ${pname} must be a list of colours, got ${JSON.stringify(v)}`);
    const out = Array.isArray(dflt) ? dflt.flat().slice() : [];
    const cap = Math.floor(out.length / 4);
    if (Array.isArray(v[0]) || typeof v[0] === 'string') {
      if (v.length > cap) throw new Error(`${where}: ${pname} holds at most ${cap} entries, got ${v.length}`);
      v.forEach((c, i) => { const c4 = colour4(c, `${where}: ${pname}[${i}]`); for (let k = 0; k < 4; k++) out[i * 4 + k] = c4[k]; });
      return out;
    }
    for (let k = 0; k < Math.min(v.length, out.length); k++) out[k] = +v[k];
    return out;
  }
  if (typeof v === 'string' && HEX.test(v) && Array.isArray(dflt)) {
    const c = hexToLinear(v);
    return dflt.length >= 4 ? [...c, dflt[3] ?? 1] : c.slice(0, dflt.length);
  }
  if (Array.isArray(dflt) && dflt.length <= 4 && !Array.isArray(dflt[0])) {
    if (typeof v === 'number' || typeof v === 'boolean') return dflt.map(() => +v);
    if (Array.isArray(v) && v.length < dflt.length && v.every((x) => typeof x === 'number')) return [...v, ...dflt.slice(v.length)];
  }
  return v;
}
// '#hex' | [r, g, b] | [r, g, b, a] → [r, g, b, a] (linear)
function colour4(c, where) {
  if (typeof c === 'string') { if (!HEX.test(c)) throw new Error(`${where}: expected '#rgb' or '#rrggbb', got "${c}"`); return [...hexToLinear(c), 1]; }
  if (Array.isArray(c) && c.length >= 3 && c.every((x) => typeof x === 'number' && Number.isFinite(x))) return [c[0], c[1], c[2], c[3] ?? 1];
  throw new Error(`${where}: expected a colour ('#hex' or [r, g, b(, a)]), got ${JSON.stringify(c)}`);
}

// ------------------------------------------------------------------------------------------------
// compile a rule list into WGSL snippets plus a uniform layout
//   compileRules(list, { kinds: ['spark', 'ash'], resources: { trail: ... } })
//   → { slots, struct, lib, emit, update, post, neighbor: { pre, each, post, radius } | null, death: [...], instances, write(f32, values) }
// Each instance has set(values): a live change through the same value shaping (what ps.rule(id, values) calls).
export function compileRules(list = [], { kinds = [], resources = {} } = {}) {
  const instances = [];
  let slot = 0;
  const names = new Map();
  const libs = [];
  for (const spec0 of list) {
    const base = typeof spec0.rule === 'string' ? RULES[spec0.rule] : spec0.rule;
    if (!base) throw new Error(`unknown rule "${spec0.rule}"; known: ${Object.keys(RULES).join(', ')}`);
    const name = typeof spec0.rule === 'string' ? spec0.rule : (spec0.id ?? 'inline');
    const def = base.build ? { ...base, ...base.build(spec0, { kinds }) } : base;
    const where = `rule ${spec0.id ?? name}`;
    const spec = def.prepare ? def.prepare({ ...spec0 }, { kinds, initial: true, original: spec0 }) : spec0;
    const n = (names.get(name) ?? 0) + 1; names.set(name, n);
    const id = spec0.id ?? (n === 1 ? name : `${name}${n}`);
    const inst = { id, name, def, phase: def.phase, base: slot, params: [], values: {}, strings: {}, only: spec0.only != null ? kindIndex(spec0.only, kinds) : null, original: spec0 };
    // slot 0 of every instance: (enabled, 0, 0, 0)
    inst.params.push({ name: 'enabled', slot: slot++, n: 1, isMeta: true }); inst.values.enabled = spec0.enabled === false ? 0 : 1;
    for (let [pname, dflt] of Object.entries(def.params ?? {})) {
      if (typeof dflt === 'string' && HEX.test(dflt)) dflt = hexToLinear(dflt);   // an inline rule's '#hex' param is a colour, not text
      let v = spec[pname] ?? dflt;
      if (typeof dflt === 'string') { inst.strings[pname] = String(v); continue; }          // text params: resource names, conditions, code
      v = shapeValue(def, pname, v, dflt, where);
      if (Array.isArray(v) && Array.isArray(v[0])) v = v.flat();                              // a matrix given as rows
      const vec4list = !!def.vec4s?.includes(pname);
      if (Array.isArray(v) && (v.length > 4 || vec4list)) {                                   // long arrays (a K×K matrix, a palette): one slot per 4 numbers
        const slots = Math.ceil(v.length / 4);
        inst.params.push({ name: pname, slot, n: v.length, slots, vec4list, dflt }); inst.values[pname] = v; slot += slots; continue;
      }
      const count = Array.isArray(v) ? v.length : 1;
      inst.params.push({ name: pname, slot: slot++, n: count, dflt }); inst.values[pname] = v;
    }
    if (inst.strings.kind != null) inst.kindIndex = inst.strings.kind === 'self' ? -1 : kindIndex(inst.strings.kind, kinds);
    // a live change: the same shaping as at build time, into the slots the instance already has
    inst.set = (values) => {
      const vals = def.prepare ? def.prepare({ ...values }, { kinds, initial: false, original: spec0 }) : values;
      for (const [k, v0] of Object.entries(vals)) {
        if (k === 'enabled') { inst.values.enabled = v0 ? 1 : 0; continue; }
        const prm = inst.params.find((p) => p.name === k);
        if (!prm) throw new Error(`${where}: has no param "${k}" (have ${inst.params.filter((p) => !p.isMeta).map((p) => p.name).join(', ')})`);
        let v = shapeValue(def, k, v0, prm.dflt, where);
        if (Array.isArray(v) && Array.isArray(v[0])) v = v.flat();
        const want = prm.n, got = Array.isArray(v) ? v.length : 1;
        if (prm.slots ? !(Array.isArray(v) && got <= prm.slots * 4) : got !== want) throw new Error(`${where}: ${k} takes ${want === 1 ? 'a number' : `${want} numbers`}, got ${JSON.stringify(v0)}`);
        inst.values[k] = v;
      }
      return inst.values;
    };
    if (def.lib && !libs.includes(def.lib)) libs.push(def.lib);
    instances.push(inst);
  }
  const slots = Math.max(1, slot);

  // substitute R.name (any depth, also inside index expressions), $local and {string} in a template for one instance
  const subR = (inst, src) => src.replace(/R\.([A-Za-z_]\w*)(\[((?:[^\[\]]|\[[^\]]*\])*)\])?/g, (m, pname, _b, idx) => {
    if (pname === 'enabled') return `RP[${inst.base}u].x`;
    const prm = inst.params.find((p) => p.name === pname);
    if (!prm) { if (pname in inst.strings) return inst.strings[pname]; throw new Error(`rule ${inst.id}: unknown param R.${pname}`); }
    // a vec4 list: entry i is the vec4 at slot + i (dynamic array indexing is fine; dynamic *component* indexing is not)
    if (prm.vec4list) { const i = idx != null ? subR(inst, idx) : '0u'; return `RP[${prm.slot}u + (${i})]`; }
    // runtime-indexed arrays: the vec4 is picked dynamically, the component through comp() (a dynamic
    // component index on a uniform makes the D3D12 compiler copy the whole array per access and run out of memory)
    if (prm.slots) { const i = idx != null ? subR(inst, idx) : '0u'; return `comp(RP[${prm.slot}u + ((${i}) >> 2u)], (${i}) & 3u)`; }
    if (idx != null) return `comp(RP[${prm.slot}u], (${subR(inst, idx)}) & 3u)`;
    const sw = ['x', 'xy', 'xyz', 'xyzw'][prm.n - 1];
    return `RP[${prm.slot}u].${sw}`;
  });
  const expand = (inst, src) => {
    if (!src) return '';
    let out = subR(inst, src);
    out = out.replace(/\$([A-Za-z_]\w*)/g, (m, v) => `r${instances.indexOf(inst)}_${v}`);
    out = out.replace(/\{(\w+)\}/g, (m, k) => (k in inst.strings ? inst.strings[k] : m));
    return out;
  };
  const gate = (inst, body) => body.trim() ? `  if (RP[${inst.base}u].x > 0.5${inst.only != null ? ` && p.kind == ${inst.only}u` : ''}) {\n${body}\n  }\n` : '';

  const emit = instances.filter((i) => i.phase === 'emit').map((i) => gate(i, expand(i, i.def.wgsl))).join('');
  const update = instances.filter((i) => i.phase === 'update').map((i) => gate(i, expand(i, i.def.wgsl))).join('');
  const post = instances.filter((i) => i.phase === 'post').map((i) => gate(i, expand(i, i.def.wgsl))).join('');
  const nb = instances.filter((i) => i.phase === 'neighbor');
  const radiusSlot = (i) => i.params.find((p) => p.name === 'radius').slot;
  const neighbor = nb.length ? {
    radius: Math.max(...nb.map((i) => i.values.radius ?? 0.1)),
    pre: nb.map((i) => expand(i, i.def.pre)).join('\n'),
    each: nb.map((i) => `if (RP[${i.base}u].x > 0.5${i.only != null ? ` && p.kind == ${i.only}u` : ''} && dist < RP[${radiusSlot(i)}u].x) { let w = 1.0 - dist / RP[${radiusSlot(i)}u].x;\n${expand(i, i.def.each)} }`).join('\n'),
    post: nb.map((i) => gate(i, expand(i, i.def.post))).join(''),
  } : null;
  const death = instances.filter((i) => i.phase === 'death');
  // module-scope WGSL: shared helpers once, then each instance's own functions
  const lib = [...libs, ...instances.filter((i) => i.def.fns).map((i) => expand(i, i.def.fns))].join('\n');

  return {
    slots, instances, emit, update, post, neighbor, death, expand, lib,
    struct: `@group(1) @binding(8) var<uniform> RP: array<vec4f, ${slots}>;`,
    bytes: slots * 16,
    // write every instance's current values into a uniform slice (f32 view)
    write(f32) {
      f32.fill(0, 0, slots * 4);
      for (const inst of instances) for (const prm of inst.params) {
        const v = inst.values[prm.name];
        if (prm.slots) { for (let k = 0; k < Math.min(v.length, prm.slots * 4); k++) f32[prm.slot * 4 + k] = +v[k]; }
        else if (prm.n === 1) f32[prm.slot * 4] = typeof v === 'boolean' ? (v ? 1 : 0) : +v;
        else for (let k = 0; k < prm.n; k++) f32[prm.slot * 4 + k] = +v[k];
      }
    },
    // the state of the vocabulary as data (what a bot reads back / stores in a recipe)
    describe() { return instances.map((i) => ({ id: i.id, rule: i.name, phase: i.phase, ...i.values, ...i.strings })); },
  };
}

function kindIndex(name, kinds) {
  if (typeof name === 'number') return name;
  const i = kinds.indexOf(name);
  if (i < 0) throw new Error(`unknown particle kind "${name}"; kinds: ${kinds.join(', ') || '(none declared)'}`);
  return i;
}

// a one-line doc of every rule, for the bot doc and the inspect tool
export function listRules() {
  return Object.entries(RULES).map(([name, r]) => ({ name, phase: r.phase, doc: r.doc, params: r.params }));
}

// ---- the registry for plugins (plugins.js) --------------------------------------------------------------
const PHASES = ['emit', 'update', 'neighbor', 'death', 'post'];
// problems with a rule definition (empty when it is fine): what `plugins check` runs before a bot-made rule enters the library
export function validateRule(def, where = 'rule') {
  if (!def || typeof def !== 'object') return [`${where}: not an object`];
  const p = [];
  if (!PHASES.includes(def.phase)) p.push(`${where}: phase must be one of ${PHASES.join(', ')}, got ${JSON.stringify(def.phase)}`);
  if (typeof def.doc !== 'string' || def.doc.trim().length < 8) p.push(`${where}: needs a doc (one line, plain words: what it does and when to reach for it)`);
  if (def.params != null && (typeof def.params !== 'object' || Array.isArray(def.params))) p.push(`${where}: params must be an object of defaults`);
  const code = def.phase === 'neighbor' ? [def.pre, def.each, def.post] : [def.wgsl];
  if (!def.build && !code.some((c) => typeof c === 'string' && c.trim())) p.push(`${where}: needs wgsl (a neighbor rule: pre / each / post), or build(spec)`);
  if (def.phase === 'neighbor' && !(def.params && 'radius' in def.params)) p.push(`${where}: a neighbor rule needs params.radius`);
  for (const c of [...code, def.fns, def.lib]) if (typeof c === 'string') { const m = checkLoops(c); if (m) p.push(`${where}: ${m}`); }
  return p;
}
// add a rule by name (a plugin's): the composer finds it like a built-in one
export function registerRule(name, def, { replaces = false } = {}) {
  if (!/^[a-zA-Z]\w*$/.test(name)) throw new Error(`registerRule: "${name}" is not a rule name (letters, digits, _)`);
  const problems = validateRule(def, `rule ${name}`);
  if (problems.length) throw new Error(problems.join('\n'));
  if (RULES[name] && !replaces) throw new Error(`registerRule: "${name}" exists (a plugin that means to replace it names it in plugin.json "replaces")`);
  RULES[name] = def; return def;
}

// ---- CPU mirrors (tests, tools, a bot checking numbers) ---------------------------------------------------
// complete elliptic integrals by the same polynomials as the WGSL
export function ellipKE(m) {
  const m1 = Math.max(1 - m, 1e-12), l = -Math.log(m1);
  const k = ((((0.01451196212 * m1 + 0.03742563713) * m1 + 0.03590092383) * m1 + 0.09666344259) * m1 + 1.38629436112)
    + ((((0.00441787012 * m1 + 0.03328355346) * m1 + 0.06880248576) * m1 + 0.12498593597) * m1 + 0.5) * l;
  const e = ((((0.01736506451 * m1 + 0.04757383546) * m1 + 0.06260601220) * m1 + 0.44325141463) * m1 + 1.0)
    + (((0.00526449639 * m1 + 0.04069697526) * m1 + 0.09200180037) * m1 + 0.24998368310) * m1 * l;
  return [k, e];
}
// one frame of the vortexRing rule in flow mode: the two RK4 substeps the WGSL takes
export function vortexRingStep(p, ring, dt) {
  const v = (q) => vortexRingVelocity(q, ring), add = (q, d, s) => q.map((x, i) => x + d[i] * s), h = dt / 2;
  let q = p.slice();
  for (let s = 0; s < 2; s++) {
    const k1 = v(q), k2 = v(add(q, k1, h / 2)), k3 = v(add(q, k2, h / 2)), k4 = v(add(q, k3, h));
    q = q.map((x, i) => x + (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) * h / 6);
  }
  return q;
}
// the vortexRing rule's velocity at point p: { center, axis, radius, core, strength } as in the rule
export function vortexRingVelocity(p, { center = [0, 0, 0], axis = [0, 1, 0], radius = 0.5, core = 0.1, strength = 1 } = {}) {
  const al = Math.hypot(...axis), ax = axis.map((x) => x / al), a = Math.max(core, 1e-4), G = 4 * Math.PI * a * strength, R = radius;
  const q = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
  const z = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2];
  const rad = [q[0] - ax[0] * z, q[1] - ax[1] * z, q[2] - ax[2] * z];
  const rho = Math.hypot(...rad);
  const er = rho > 1e-9 ? rad.map((x) => x / rho) : [0, 0, 0];
  const a2 = a * a, A = (rho + R) ** 2 + z * z + a2, B = (rho - R) ** 2 + z * z + a2;
  const [K, E] = ellipKE(4 * rho * R / A);
  const s = G / (2 * Math.PI * Math.sqrt(A));
  const uz = s * (K + (R * R - rho * rho - z * z - a2) / B * E);
  const ur = s * z / Math.max(rho, 1e-4 * R) * (-K + (R * R + rho * rho + z * z + a2) / B * E);
  return [ax[0] * uz + er[0] * ur, ax[1] * uz + er[1] * ur, ax[2] * uz + er[2] * ur];
}
// the streak draw's coverage (particles.js, mode 'streak') and the shadow's grain, as the WGSL computes them
// erf by Abramowitz & Stegun 7.1.26 (|error| < 1.5e-7), the same polynomial
export function erf(x) {
  const ax = Math.abs(x), t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return x >= 0 ? y : -y;
}
// a strip of half-width h smoothed by a Gaussian of σ, at distance d from its middle: across, it integrates to 2h
export function bandProfile(d, h, sigma) { const k = Math.SQRT1_2 / sigma; return 0.5 * (erf((d + h) * k) - erf((d - h) * k)); }
// that profile turned round a point, integrated over the plane: π((h² + σ²) erf(h / √2σ) + √(2/π) σ h e^(−h² / 2σ²))
export function discIntegral(h, sigma) {
  return Math.PI * ((h * h + sigma * sigma) * erf(h * Math.SQRT1_2 / sigma) + Math.sqrt(2 / Math.PI) * sigma * h * Math.exp(-0.5 * h * h / (sigma * sigma)));
}
// one streak of half-width `half` and length `len` (pixels): its smoothing σ (0.6 px and `soft` × the half-width),
// its true ink in pixels² (a fibre's capsule, or at blur 1 a dot's disc spread along it) and the factor the draw scales
// the smoothed capsule by so that it lays down exactly that ink
export function streakInk({ half, len = 0, soft = 0.25, blur = 0 }) {
  const h = half, sigma = Math.sqrt(0.36 + soft * soft * h * h);
  const b = Math.min(Math.max(blur, 0), 1);
  const area = (2 * h * len + Math.PI * h * h) * (1 - b) + Math.PI * h * h * b;
  return { sigma, area, ink: area / (2 * h * len + discIntegral(h, sigma)) };
}
// the light a particle gets under grain: lit fully with probability q, else T·(1 − grain); u is its fixed random number.
// Over u uniform in [0, 1) the mean is exactly T
export function grainLight(T, grain, u) {
  const g = Math.min(Math.max(grain, 0), 1);
  if (g <= 0) return T;
  const td = T * (1 - g), q = (T - td) / Math.max(1 - td, 1e-6);
  return u < q ? 1 : td;
}

// the morph rule's signed distance for one shape (as data) at point q in the shape's frame
export function shapeDistance(shape, q) {
  const [a, b] = packShape(shape, 0);
  const p = [q[0] - b[0], q[1] - b[1], q[2] - b[2]];
  const len = (v) => Math.hypot(...v);
  switch (a[0]) {
    case 0: return len(p) - a[1];
    case 1: { const r = b[3], d = [0, 1, 2].map((i) => Math.abs(p[i]) - Math.max(a[1 + i] - r, 0)); return len(d.map((x) => Math.max(x, 0))) + Math.min(Math.max(...d), 0) - r; }
    case 2: return Math.hypot(Math.hypot(p[0], p[2]) - a[1], p[1]) - a[2];
    case 3: return len([p[0], p[1] - Math.min(Math.max(p[1], -a[2]), a[2]), p[2]]) - a[1];
    case 4: { const d = [Math.hypot(p[0], p[2]) - a[1], Math.abs(p[1]) - a[2]]; return Math.min(Math.max(d[0], d[1]), 0) + Math.hypot(Math.max(d[0], 0), Math.max(d[1], 0)); }
    default: { const r = [a[1], a[2], a[3]].map((x) => Math.max(x, 1e-4)); const k0 = len(p.map((x, i) => x / r[i])), k1 = len(p.map((x, i) => x / (r[i] * r[i]))); return k0 * (k0 - 1) / Math.max(k1, 1e-9); }
  }
}
