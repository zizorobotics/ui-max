// Dust & smoke on the CPU: curl noise, the rule composer's value shaping, the vortex ring field, morph shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeNoise } from '../../lib/engine/random.js';
import { compileRules, RULES, listRules, vortexRingVelocity, vortexRingStep, shapeDistance, ellipKE } from '../../lib/engine/rules.js';
import { hexToLinear } from '../../lib/engine/drivers.js';

const near = (a, b, eps) => Math.abs(a - b) <= eps;

test('noise3d: smooth simplex noise in ±1 whose analytic gradient matches its central differences, with no jumps', () => {
  const nz = makeNoise(7), h = 1e-5, val = (q) => nz.noise3d(q[0], q[1], q[2])[0];
  let lo = 0, hi = 0, jump = 0;
  for (let k = 0; k < 4000; k++) {
    const p = [Math.sin(k * 1.7) * 9, Math.cos(k * 0.37) * 9, (k % 17) * 0.61 - 5 + k * 1e-3];
    const [v, dx, dy, dz] = nz.noise3d(...p);
    lo = Math.min(lo, v); hi = Math.max(hi, v);
    const fd = [0, 1, 2].map((i) => { const a = p.slice(), b = p.slice(); a[i] += h; b[i] -= h; return (val(a) - val(b)) / (2 * h); });
    assert.ok(near(dx, fd[0], 1e-4) && near(dy, fd[1], 1e-4) && near(dz, fd[2], 1e-4), `gradient ${[dx, dy, dz]} vs ${fd} at ${p}`);
    jump = Math.max(jump, Math.abs(val([p[0] + 1e-9, p[1] + 1e-9, p[2] + 1e-9]) - v));
  }
  assert.ok(lo > -1.05 && hi < 1.05 && hi - lo > 1.2, `range ${lo}..${hi}`);
  assert.ok(jump < 1e-6, `the field jumps by ${jump} over 1e-9`);
});

test('curl3: divergence-free, equal to the curl of its potential, seeded', () => {
  const nz = makeNoise(3), h = 1e-4;
  let mag = 0;
  for (let k = 0; k < 300; k++) {
    const p = [k * 0.173 - 20, Math.sin(k) * 4, Math.cos(k * 0.3) * 4];
    const c = nz.curl3(...p);
    mag += Math.hypot(...c);
    // divergence by central differences of the field itself
    let div = 0;
    for (let i = 0; i < 3; i++) { const a = p.slice(), b = p.slice(); a[i] += h; b[i] -= h; div += (nz.curl3(...a)[i] - nz.curl3(...b)[i]) / (2 * h); }
    assert.ok(Math.abs(div) < 1e-4, `divergence ${div} at ${p}`);
    // the same curl from finite differences of the potential (n(p), n(p + [31.7,0,0]), n(p + [0,57.3,0]))
    const n = (q, o) => nz.noise3d(q[0] + o[0], q[1] + o[1], q[2] + o[2])[0];
    const d = (o, i) => { const a = p.slice(), b = p.slice(); a[i] += h; b[i] -= h; return (n(a, o) - n(b, o)) / (2 * h); };
    const ox = [0, 0, 0], oy = [31.7, 0, 0], oz = [0, 57.3, 0];
    const fd = [d(oz, 1) - d(oy, 2), d(ox, 2) - d(oz, 0), d(oy, 0) - d(ox, 1)];
    assert.ok(Math.hypot(c[0] - fd[0], c[1] - fd[1], c[2] - fd[2]) < 1e-5, `curl ${c} vs finite differences ${fd}`);
  }
  assert.ok(mag / 300 > 0.3, `curl is too weak to be noise: mean |v| ${mag / 300}`);
  const out = [0, 0, 0];
  assert.equal(nz.curl3(1, 2, 3, out), out, 'curl3 writes into out');
  assert.deepEqual(makeNoise(3).curl3(1, 2, 3), nz.curl3(1, 2, 3), 'same seed, same field');
  assert.notDeepEqual(makeNoise(4).curl3(1, 2, 3), nz.curl3(1, 2, 3), 'another seed, another field');
});

test('rules: enum names, #hex colours, broadcast numbers and short vectors are shaped like the defaults', () => {
  const c = compileRules([
    { rule: 'vortexRing', mode: 'force' }, { rule: 'bounds', mode: 'wrap' }, { rule: 'birthColor', a: '#ff8800', b: [0.2, 0.3, 0.4] },
    { rule: 'contain', scale: 2 }, { rule: 'gravity', g: -9.8 },
  ]);
  const v = Object.fromEntries(c.instances.map((i) => [i.id, i.values]));
  assert.equal(v.vortexRing.mode, 1); assert.equal(v.bounds.mode, 1);
  assert.deepEqual(v.birthColor.a, [...hexToLinear('#ff8800'), 1]);
  assert.deepEqual(v.birthColor.b, [0.2, 0.3, 0.4, 1], 'an rgb colour gets the default alpha');
  assert.deepEqual(v.contain.scale, [2, 2, 2]); assert.deepEqual(v.gravity.g, [-9.8, -9.8, -9.8]);
  assert.throws(() => compileRules([{ rule: 'vortexRing', mode: 'spin' }]), /mode must be one of flow, force/);
  // live changes go through the same shaping and keep the slot sizes
  const inst = c.instances.find((i) => i.id === 'birthColor');
  inst.set({ a: '#000000' }); assert.deepEqual(inst.values.a, [0, 0, 0, 1]);
  assert.throws(() => inst.set({ a: [1, 2, 3, 4, 5] }), /takes 4 numbers/);
  assert.throws(() => inst.set({ nope: 1 }), /has no param "nope"/);
});

test('rules: an inline rule\'s \'#hex\' param is a colour (linear RGB in a slot), not text pasted into WGSL', () => {
  // as a document delivers it: the resolver passes '#hex' through, in the params and as an override
  const def = { phase: 'update', params: { c0: '#7a3cc8', c1: '#22a0c0', when: 'false' }, wgsl: 'if ({when}) { p.life = 0.0; } p.color = vec4f(mix(R.c0, R.c1, 0.5), 1.0);' };
  const c = compileRules([{ id: 'palette', rule: def, c1: '#ff0000' }]);
  const v = c.instances[0].values;
  assert.deepEqual(v.c0, hexToLinear('#7a3cc8')); assert.deepEqual(v.c1, [1, 0, 0]);
  assert.ok(!c.update.includes('#'), `a hex string reached the WGSL: ${c.update}`);
  assert.match(c.update, /mix\(RP\[\d+u\]\.xyz, RP\[\d+u\]\.xyz, 0\.5\)/);
  assert.match(c.update, /if \(false\)/, 'text params stay text');
  c.instances[0].set({ c0: '#000000' }); assert.deepEqual(v.c0, [0, 0, 0]);
});

test('rules: a vec4 list (a palette) reads entry i whole and flattens colours in any form', () => {
  const def = { phase: 'emit', params: { pal: new Array(16).fill(0), n: 0 }, vec4s: ['pal'], wgsl: 'p.color = R.pal[u32(R.n)];' };
  const c = compileRules([{ rule: def, id: 'p', pal: ['#ffffff', [0.5, 0.25, 0.125], [0, 0, 0, 0.5]], n: 2 }]);
  const inst = c.instances[0];
  assert.deepEqual(inst.values.pal, [1, 1, 1, 1, 0.5, 0.25, 0.125, 1, 0, 0, 0, 0.5, 0, 0, 0, 0]);
  const slot = inst.params.find((p) => p.name === 'pal').slot;
  assert.ok(c.emit.includes(`RP[${slot}u + (u32(RP[`), `vec4 list not indexed whole: ${c.emit}`);
  assert.throws(() => compileRules([{ rule: def, id: 'p', pal: ['#fff', '#fff', '#fff', '#fff', '#fff'] }]), /at most 4 entries/);
});

test('rules: helpers reach module scope once; morph builds one term per shape and packs shapes as numbers', () => {
  const c = compileRules([
    { rule: 'vortexRing' }, { rule: 'vortexRing', id: 'second' },
    { rule: 'morph', shapes: [{ sdf: 'sphere', radius: 0.8 }, { sdf: 'box', size: [1.2, 1, 0.8], round: 0.1 }, { sdf: 'torus', radius: 0.6, tube: 0.2 }], blend: 1.5 },
  ]);
  assert.equal(c.lib.split('fn vortex_ring_vel').length, 2, 'the ring helper is included exactly once');
  assert.ok(/fn r2_field\(q: vec3f, b: f32\)/.test(c.lib) && (c.lib.match(/morph_sd\(RP/g) ?? []).length === 3, 'three shape terms');
  assert.ok(c.post.includes('clamp(RP[') && c.post.includes('2.0)'), 'blend clamped to the last shape');
  const m = c.instances.find((i) => i.id === 'morph').values;
  assert.deepEqual(m.s1a, [1, 0.6, 0.5, 0.4]); assert.deepEqual(m.s1b, [0, 0, 0, 0.1]); assert.deepEqual(m.s2a, [2, 0.6, 0.2, 0]);
  assert.throws(() => compileRules([{ rule: 'morph', shapes: [{ sdf: 'cone' }] }]), /unknown sdf "cone"/);
  assert.throws(() => compileRules([{ rule: 'morph', shapes: [1, 2, 3, 4, 5].map(() => ({ sdf: 'sphere' })) }]), /1 to 4 shapes/);
  assert.ok(listRules().some((r) => r.name === 'morph' && r.phase === 'post') && RULES.contain.phase === 'update');
});

test('elliptic integrals: Hastings polynomials match tabulated K and E', () => {
  const [k0, e0] = ellipKE(0), [k5, e5] = ellipKE(0.5), [k9, e9] = ellipKE(0.9);
  assert.ok(near(k0, Math.PI / 2, 1e-7) && near(e0, Math.PI / 2, 1e-7));
  assert.ok(near(k5, 1.8540746773, 1e-7) && near(e5, 1.3506438810, 1e-7));
  assert.ok(near(k9, 2.5780921134, 1e-7) && near(e9, 1.1047747327, 1e-7));
});

test('vortexRing field: the centre speed in closed form, divergence-free, a dipole far away, strength = the swirl about the core', () => {
  const ring = { center: [0.2, -0.1, 0.3], axis: [0.3, 1, 0.2], radius: 0.5, core: 0.08, strength: 1.7 };
  const al = Math.hypot(...ring.axis), ax = ring.axis.map((x) => x / al);
  const a = ring.core, R = ring.radius, G = 4 * Math.PI * a * ring.strength;
  // at the centre: u = Γ R² / (2 (R² + a²)^1.5) along the axis
  const vc = vortexRingVelocity(ring.center, ring), want = G * R * R / (2 * (R * R + a * a) ** 1.5);
  for (let i = 0; i < 3; i++) assert.ok(near(vc[i], ax[i] * want, 1e-9), `centre velocity ${vc} vs ${want} along the axis`);
  // divergence by central differences, near and far from the core
  const h = 1e-5;
  for (const p of [[0.7, 0.1, 0.3], [0.2, 0.4, 0.3], [0.9, -0.5, 0.1], [0.25, -0.1, 0.33], [0.68, -0.08, 0.35]]) {
    let div = 0;
    for (let i = 0; i < 3; i++) { const q = p.slice(), r = p.slice(); q[i] += h; r[i] -= h; div += (vortexRingVelocity(q, ring)[i] - vortexRingVelocity(r, ring)[i]) / (2 * h); }
    assert.ok(Math.abs(div) < 1e-3 * Math.max(1, Math.hypot(...vortexRingVelocity(p, ring))), `divergence ${div} at ${p}`);
  }
  // far away on the axis the ring is a dipole: doubling the distance divides the speed by 8
  const far = (d) => Math.hypot(...vortexRingVelocity(ring.center.map((c, i) => c + ax[i] * d), ring));
  assert.ok(near(far(16) / far(8), 1 / 8, 0.002), `far-field ratio ${far(16) / far(8)}`);
  // strength is the swirl about the core: the ring's own drift adds on the inner side and takes away on the outer one,
  // so the two peaks (in the ring's plane) straddle it and their mean is the strength within 10 %
  const e1 = [1, 0, 0].map((x, i) => x - ax[i] * ax[0]), el = Math.hypot(...e1), er = e1.map((x) => x / el);
  const peak = (sgn) => { let m = 0; for (let s = 0.005; s < 0.3; s += 0.001) m = Math.max(m, Math.hypot(...vortexRingVelocity(ring.center.map((c, i) => c + er[i] * (R + sgn * s)), ring))); return m; };
  const inner = peak(-1), outer = peak(1);
  assert.ok(inner > ring.strength && outer < ring.strength, `inner ${inner} and outer ${outer} should straddle ${ring.strength}`);
  assert.ok(near((inner + outer) / 2, ring.strength, 0.1 * ring.strength), `mean swirl ${(inner + outer) / 2} for strength ${ring.strength} (inner ${inner}, outer ${outer})`);
});

test('vortexRing flow step: at 12.5 fps the RK4 substeps follow the true path round the core, where Euler strays', () => {
  const ring = { center: [0, 0, 0], axis: [0, 1, 0], radius: 0.6, core: 0.2, strength: 2.6 }, dt = 0.08;
  const v = (p) => vortexRingVelocity(p, ring), add = (p, d, s) => p.map((x, k) => x + d[k] * s);
  // the reference path: RK4 with 64 substeps per frame
  const rk4 = (p, h) => { const k1 = v(p), k2 = v(add(p, k1, h / 2)), k3 = v(add(p, k2, h / 2)), k4 = v(add(p, k3, h)); return p.map((x, k) => x + (k1[k] + 2 * k2[k] + 2 * k3[k] + k4[k]) * h / 6); };
  let ref = [0.75, 0, 0], mid = ref.slice(), eul = ref.slice(), worstMid = 0, worstEul = 0;
  for (let i = 0; i < 25; i++) {
    for (let s = 0; s < 64; s++) ref = rk4(ref, dt / 64);
    mid = vortexRingStep(mid, ring, dt);
    eul = add(eul, v(eul), dt);
    worstMid = Math.max(worstMid, Math.hypot(...mid.map((x, k) => x - ref[k])));
    worstEul = Math.max(worstEul, Math.hypot(...eul.map((x, k) => x - ref[k])));
  }
  assert.ok(worstMid < 0.05, `the midpoint step strays ${worstMid.toFixed(3)} from the true path`);
  assert.ok(worstEul > 4 * worstMid, `Euler (${worstEul.toFixed(3)}) should stray much further than the midpoint step (${worstMid.toFixed(3)})`);
});

test('morph shapes: signed distances of sphere, box, rounded box, torus, capsule, cylinder, ellipsoid', () => {
  assert.ok(near(shapeDistance({ sdf: 'sphere', radius: 0.5 }, [0, 0.8, 0]), 0.3, 1e-12));
  assert.ok(near(shapeDistance({ sdf: 'box', size: [1, 2, 1] }, [0, 0, 0]), -0.5, 1e-12));
  assert.ok(near(shapeDistance({ sdf: 'box', size: [1, 1, 1] }, [1, 1, 0.5]), Math.SQRT2 / 2, 1e-12));
  assert.ok(near(shapeDistance({ sdf: 'box', size: [1, 1, 1], round: 0.1 }, [0.6, 0, 0]), 0.1, 1e-12));
  assert.ok(near(shapeDistance({ sdf: 'torus', radius: 0.6, tube: 0.2 }, [0.6, 0, 0]), -0.2, 1e-12));
  assert.ok(near(shapeDistance({ sdf: 'capsule', radius: 0.2, height: 1 }, [0, 0.9, 0]), 0.2, 1e-12));
  assert.ok(near(shapeDistance({ sdf: 'cylinder', radius: 0.5, height: 1 }, [0, 0, 0.75]), 0.25, 1e-12));
  assert.ok(near(shapeDistance({ sdf: 'ellipsoid', size: [2, 1, 1] }, [1, 0, 0]), 0, 1e-9));
  assert.ok(near(shapeDistance({ sdf: 'sphere', radius: 0.5, offset: [1, 0, 0] }, [1, 0, 0]), -0.5, 1e-12));
});
