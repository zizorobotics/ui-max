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
// Adding a rule = adding an entry here (plus a test). Pieces may also pass inline rules:
//   { rule: { phase: 'update', params: { k: 1 }, wgsl: 'p.vel.y += R.k * dt;' } }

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

  // ---- bounds and collisions ---------------------------------------------------------------------
  bounds: { phase: 'post', doc: 'a box: mode 0 kills outside, 1 wraps around, 2 bounces', params: { min: [-1, -1, -1], max: [1, 1, 1], mode: 1, bounce: 0.5 },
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
  brightness: { phase: 'update', doc: 'constant brightness multiplier (aux.w)', params: { value: 1 }, wgsl: `p.aux.w = R.value;` },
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

// ------------------------------------------------------------------------------------------------
// compile a rule list into WGSL snippets plus a uniform layout
//   compileRules(list, { kinds: ['spark', 'ash'], resources: { trail: ... } })
//   → { slots, struct, emit, update, neighbor: { pre, each, post, radius } | null, death: [...], instances, write(f32, values) }
export function compileRules(list = [], { kinds = [], resources = {} } = {}) {
  const instances = [];
  let slot = 0;
  const names = new Map();
  for (const spec of list) {
    const def = typeof spec.rule === 'string' ? RULES[spec.rule] : spec.rule;
    if (!def) throw new Error(`unknown rule "${spec.rule}"; known: ${Object.keys(RULES).join(', ')}`);
    const name = typeof spec.rule === 'string' ? spec.rule : (spec.id ?? 'inline');
    const n = (names.get(name) ?? 0) + 1; names.set(name, n);
    const id = spec.id ?? (n === 1 ? name : `${name}${n}`);
    const inst = { id, name, def, phase: def.phase, base: slot, params: [], values: {}, strings: {}, only: spec.only != null ? kindIndex(spec.only, kinds) : null };
    // slot 0 of every instance: (enabled, 0, 0, 0)
    inst.params.push({ name: 'enabled', slot: slot++, n: 1, isMeta: true }); inst.values.enabled = spec.enabled === false ? 0 : 1;
    for (const [pname, dflt] of Object.entries(def.params ?? {})) {
      let v = spec[pname] ?? dflt;
      if (typeof dflt === 'string') { inst.strings[pname] = String(v); continue; }          // text params: resource names, conditions, code
      if (Array.isArray(v) && Array.isArray(v[0])) v = v.flat();                              // a matrix given as rows
      if (Array.isArray(v) && v.length > 4) {                                                   // long arrays (a K×K matrix): one slot per 4 numbers
        const slots = Math.ceil(v.length / 4);
        inst.params.push({ name: pname, slot, n: v.length, slots }); inst.values[pname] = v; slot += slots; continue;
      }
      const count = Array.isArray(v) ? v.length : 1;
      inst.params.push({ name: pname, slot: slot++, n: count }); inst.values[pname] = v;
    }
    if (inst.strings.kind != null) inst.kindIndex = inst.strings.kind === 'self' ? -1 : kindIndex(inst.strings.kind, kinds);
    instances.push(inst);
  }
  const slots = Math.max(1, slot);

  // substitute R.name (any depth, also inside index expressions), $local and {string} in a template for one instance
  const subR = (inst, src) => src.replace(/R\.([A-Za-z_]\w*)(\[((?:[^\[\]]|\[[^\]]*\])*)\])?/g, (m, pname, _b, idx) => {
    if (pname === 'enabled') return `RP[${inst.base}u].x`;
    const prm = inst.params.find((p) => p.name === pname);
    if (!prm) { if (pname in inst.strings) return inst.strings[pname]; throw new Error(`rule ${inst.id}: unknown param R.${pname}`); }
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

  return {
    slots, instances, emit, update, post, neighbor, death, expand,
    struct: `@group(1) @binding(8) var<uniform> RP: array<vec4f, ${slots}>;`,
    bytes: slots * 16,
    // write every instance's current values into a uniform slice (f32 view)
    write(f32) {
      f32.fill(0, 0, slots * 4);
      for (const inst of instances) for (const prm of inst.params) {
        const v = inst.values[prm.name];
        if (prm.slots) { for (let k = 0; k < v.length; k++) f32[prm.slot * 4 + k] = +v[k]; }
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
