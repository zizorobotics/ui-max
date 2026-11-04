// Dust & smoke: the opacity shadow map, the smoke shade, vortexRing, contain, morph, the birth palette.
// Every test proves a number: a transmittance, a brightness ratio, a radius, a direction, a colour, a distance.
import { ParticleSystem } from '../../lib/engine/index.js';
import { Camera } from '../../lib/engine/camera.js';
import { vortexRingVelocity, vortexRingStep, shapeDistance } from '../../lib/engine/rules.js';
import { hexToLinear } from '../../lib/engine/drivers.js';
import { engine, assert, near } from './harness.js';

const field = (alive, i, k) => alive.data[i * alive.stride + k];   // 0..2 pos, 3 life, 4..6 vel, 7 age, 8..11 color, 12..15 misc, 16..19 aux
const pos = (alive, i) => [field(alive, i, 0), field(alive, i, 1), field(alive, i, 2)];

// n frames of one system; draw(g) adds passes; readAt: the frame whose hdr image comes back raw
async function run(e, ps, frames, { dt = 0.1, emit = null, camera = null, draw = false, readAt = -1, clear = [0, 0, 0, 0] } = {}) {
  let rb = null;
  for (let f = 0; f < frames; f++) {
    const g = e.beginFrame({ frame: f, time: f * dt, dt }, camera);
    if (emit && f === 0) for (const [n, which] of emit) ps.emit(n, which);
    ps.step(g, { dt, frame: f });
    if (draw) {
      const hdr = g.texture('hdr');
      g.pass('draw', { color: [{ handle: hdr, clear: { r: clear[0], g: clear[1], b: clear[2], a: clear[3] } }] }, (pass) => ps.draw(pass));
      g.keep(hdr);
      if (f === readAt) { g.pin(hdr); rb = e.readback(hdr, { raw: true }); }
    }
    e.endFrame(g);
  }
  await e.device.queue.onSubmittedWorkDone();
  return rb ? await rb : null;
}
const cam = (eye, target = [0, 0, 0], fov = 50) => { const c = new Camera({ fov }); c.lookAt(eye, target); return c; };
// a world point → pixel (x right, y down) for a camera and image size
function project(c, p, w, h) {
  c.update(w / h);
  const m = c.viewProj, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], ww = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [(x / ww * 0.5 + 0.5) * w, (0.5 - y / ww * 0.5) * h];
}
const at = (rb, x, y, c = 0) => rb.data[(Math.floor(y) * rb.width + Math.floor(x)) * 4 + c];

export const tests = {
  async 'smoke: the smoke shade dims a particle without thinning it (soft lets the background through)'() {
    // one big black sprite at brightness 0.25 over a white ground: smoke still hides the ground, soft lets 75 % through
    const out = {};
    for (const shade of ['smoke', 'soft']) {
      const e = await engine(64, 64);
      const ps = new ParticleSystem(e, { label: shade, capacity: 64, size: 0.4, shade, blend: 'premultiplied',
        emitters: [{ shape: 'point', life: 10, color: [0, 0, 0, 1] }], rules: [{ rule: 'brightness', value: 0.25 }] });
      const rb = await run(e, ps, 2, { emit: [[1, 0]], camera: cam([0, 0, 2]), draw: true, readAt: 1, clear: [1, 1, 1, 1] });
      out[shade] = at(rb, 32, 32);
      await e.shaders.check();
    }
    assert(out.smoke < 0.01, `smoke let the ground through: ${out.smoke}`);
    assert(near(out.soft, 0.75, 0.02), `soft should pass 75 % of the ground, got ${out.soft}`);
  },

  async 'smoke: a particle behind a dense slab reads darker than one in front by the expected transmittance'() {
    // a thin slab of 200k dark dust between two probes, the light straight down. The slab's optical depth from the model:
    // N · alpha · (2 h²) / area, h the sprite's world half-size; the probe under it must read exp(−that) of the one above
    const e = await engine(128, 128);
    const N = 200_000, alpha = 0.01, size = 0.01, area = 0.6 * 0.6, absorb = 1;
    const tauExpected = absorb * N * alpha * 2 * size * size / area;
    const top = [-0.15, 0.4, 0], below = [-0.2, -0.1, 0, 0.1, 0.2].map((x) => [x, -0.4, 0]);
    const ps = new ParticleSystem(e, { label: 'slab', capacity: N + 16, size, shade: 'square', blend: 'additive',
      emitters: [{ id: 'slab', shape: 'box', extent: [0.6, 0.02, 0.6], life: 10, color: [0, 0, 0, alpha] },
        { id: 'top', shape: 'point', center: top, life: 10, color: [1, 1, 1, 1e-6], sizeRange: 3 },
        ...below.map((p, i) => ({ id: `below${i}`, shape: 'point', center: p, life: 10, color: [1, 1, 1, 1e-6], sizeRange: 3 }))],
      shadow: { light: [0, 1, 0], res: 64, slices: 16, absorb, ambient: 0, intensity: 1 } });
    const c = cam([0, 0, 2]);
    const rb = await run(e, ps, 2, { emit: [[N, 'slab'], [1, 'top'], ...below.map((p, i) => [1, `below${i}`])], camera: c, draw: true, readAt: 1 });
    const [tx, ty] = project(c, top, 128, 128);
    const lit = at(rb, tx, ty);
    const shaded = below.map((p) => { const [x, y] = project(c, p, 128, 128); return at(rb, x, y) / lit; });
    const ratio = shaded.reduce((a, b) => a + b, 0) / shaded.length, expected = Math.exp(-tauExpected);
    console.warn(`[smoke] slab: tau expected ${tauExpected.toFixed(3)}, T expected ${expected.toFixed(3)}, measured ${ratio.toFixed(3)} (probes ${shaded.map((x) => x.toFixed(3)).join(' ')}; lit probe ${lit.toFixed(3)})`);
    assert(near(lit, 1, 0.02), `the probe above the slab should be fully lit, got ${lit}`);
    assert(near(ratio, expected, 0.03), `the probes below the slab read ${ratio.toFixed(3)} of the lit one; expected exp(-${tauExpected.toFixed(3)}) = ${expected.toFixed(3)}`);
    await e.shaders.check();
  },

  async 'smoke: a self-shadowed ball is darker on the side away from the light, and only with the shadow'() {
    const ratios = {};
    for (const withShadow of [true, false]) {
      const e = await engine(96, 96);
      const ps = new ParticleSystem(e, { label: 'ball', capacity: 200_000, size: 1.2, screenSpace: true, shade: 'smoke', blend: 'premultiplied', sort: 'depth', zrange: [0.5, 5],
        emitters: [{ shape: 'sphere', radius: 0.5, life: 10, color: [0.9, 0.9, 0.9, 0.05] }],
        shadow: withShadow ? { light: [1, 0, 0], absorb: 1, ambient: 0.05 } : null });
      const rb = await run(e, ps, 2, { emit: [[200_000, 0]], camera: cam([0, 0, 2.2]), draw: true, readAt: 1 });
      // mean brightness over the ball's covered pixels, left half against right half
      let l = 0, ln = 0, r = 0, rn = 0;
      for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
        const a = at(rb, x, y, 3); if (a < 0.5) continue;
        const v = at(rb, x, y, 0);
        if (x < 44) { l += v; ln++; } else if (x >= 52) { r += v; rn++; }
      }
      assert(ln > 200 && rn > 200, `the ball covers too few pixels: ${ln}, ${rn}`);
      ratios[withShadow] = (r / rn) / (l / ln);
      await e.shaders.check();
    }
    console.warn(`[smoke] ball lit/shadowed side brightness: ${ratios.true.toFixed(2)} with the shadow, ${ratios.false.toFixed(2)} without`);
    assert(ratios.true > 2.5, `the side facing the light should be much brighter: ratio ${ratios.true.toFixed(2)}`);
    assert(near(ratios.false, 1, 0.15), `without a shadow both sides should match: ratio ${ratios.false.toFixed(2)}`);
  },

  async 'smoke: the shadow map is a transmittance: 1 in front, never rising along the light, dark behind a dense ball, deterministic'() {
    const maps = [];
    for (let k = 0; k < 2; k++) {
      const e = await engine(32, 32);
      const ps = new ParticleSystem(e, { label: 'map', capacity: 100_000, size: 0.02, shade: 'smoke', blend: 'premultiplied',
        emitters: [{ shape: 'sphere', radius: 0.5, life: 10, color: [1, 1, 1, 0.2] }], rules: [{ rule: 'curl', strength: 0.5 }],
        shadow: { light: [0.3, 1, 0.2], res: 32, slices: 8, absorb: 1 } });
      await run(e, ps, 3, { emit: [[100_000, 0]], camera: cam([0, 0, 2]) });
      maps.push(await ps.readShadow());
      await e.shaders.check();
    }
    const { res, layers, T, box } = maps[0];
    const col = (x, y, z) => T[x + y * res + z * res * res];
    for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
      assert(col(x, y, 0) === 1, `front layer must be 1 at ${x},${y}: ${col(x, y, 0)}`);
      for (let z = 1; z < layers; z++) assert(col(x, y, z) <= col(x, y, z - 1) + 1e-3, `transmittance rose along the light at ${x},${y},${z}`);
    }
    const mid = res >> 1;
    assert(col(mid, mid, layers - 1) < 0.05, `behind the ball's middle the light should be nearly gone: ${col(mid, mid, layers - 1)}`);
    assert(col(0, 0, layers - 1) > 0.99, `a corner column sees no dust: ${col(0, 0, layers - 1)}`);
    // the fitted box holds the ball (radius 0.5) with a little room
    const side = box.hi[0] - box.lo[0];
    assert(side > 1.0 && side < 1.25, `fitted box side ${side}`);
    for (let i = 0; i < T.length; i++) if (T[i] !== maps[1].T[i]) throw new Error(`two identical runs gave different maps at ${i}: ${T[i]} vs ${maps[1].T[i]}`);
  },

  async 'smoke: shadow numbers change live without a rebuild (the lit side follows the light)'() {
    const e = await engine(64, 64);
    const ps = new ParticleSystem(e, { label: 'live', capacity: 60_000, size: 1.5, screenSpace: true, shade: 'smoke', blend: 'premultiplied', sort: 'depth', zrange: [0.5, 5],
      emitters: [{ shape: 'sphere', radius: 0.5, life: 100, color: '#e6e6e6' }], rules: [{ rule: 'brightness', value: 1 }],
      shadow: { light: [1, 0, 0], absorb: 2, ambient: '#0d0d0d' } });
    ps.rule('emitter0', { color: [0.9, 0.9, 0.9, 0.08] });
    const c = cam([0, 0, 2.2]);
    const side = (rb) => { let l = 0, r = 0; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { if (x < 28) l += at(rb, x, y); else if (x >= 36) r += at(rb, x, y); } return r / l; };
    const a = await run(e, ps, 2, { emit: [[60_000, 0]], camera: c, draw: true, readAt: 1 });
    const pipelines = e.shaders.compute.size + e.shaders.render.size;
    ps.rule('shadow', { light: [-1, 0, 0] });
    const b = await run(e, ps, 2, { camera: c, draw: true, readAt: 1 });
    assert(e.shaders.compute.size + e.shaders.render.size === pipelines, 'a shadow edit rebuilt a pipeline');
    assert(side(a) > 2 && side(b) < 0.5, `the lit side did not follow the light: right/left ${side(a).toFixed(2)} then ${side(b).toFixed(2)}`);
    assert(ps.describe().shadow.light[0] === -1, 'describe() does not report the live light');
    await e.shaders.check();
  },

  async 'smoke: contain holds a cloud flying outward within its radius plus the spring margin'() {
    const e = await engine(8, 8);
    const R = 0.6, k = 60, damping = 6, speed = 1.5, dt = 1 / 30;
    const ps = new ParticleSystem(e, { label: 'contain', capacity: 4096,
      emitters: [{ shape: 'sphere', radius: 0.2, velocity: 'radial', speed: [0.5, speed], life: 100 }],
      rules: [{ rule: 'contain', radius: R, stiffness: k, damping }] });
    // the same wall on the CPU for the fastest particle: it meets the wall at full speed
    let x = 0, v = speed, worst = 0;
    for (let i = 0; i < 400; i++) { if (x > 0) v -= (x * k * dt + Math.max(v, 0) * (1 - Math.exp(-damping * dt))); x += v * dt; worst = Math.max(worst, x); }
    // the cloud's outer radius over three seconds, read every few frames
    let maxR = 0, frames = 0;
    for (let round = 0; round < 15; round++) {
      await run(e, ps, 6, { dt, emit: round === 0 ? [[3000, 0]] : null });
      frames += 6;
      const alive = await ps.readAlive();
      assert(alive.count === 3000, `particles were lost: ${alive.count}`);
      for (let i = 0; i < alive.count; i++) maxR = Math.max(maxR, Math.hypot(...pos(alive, i)));
    }
    console.warn(`[smoke] contain: max radius ${maxR.toFixed(3)} over ${frames} frames for a wall at ${R} (CPU worst overshoot ${worst.toFixed(3)})`);
    assert(maxR <= R + worst + 0.01, `a particle got out to ${maxR.toFixed(3)}; the wall at ${R} allows ${(R + worst).toFixed(3)}`);
    assert(maxR > R + 0.25 * worst, `the cloud never pressed into the wall (max ${maxR.toFixed(3)}): the test proves nothing`);
    await e.shaders.check();
  },

  async 'smoke: a vortex ring moves fluid through its middle along +axis, back outside, and circulates the core in that sense'() {
    const e = await engine(8, 8);
    const ring = { center: [0, 0, 0], axis: [0, 1, 0], radius: 0.5, core: 0.1, strength: 2 };
    const probes = { axis: [0, 0, 0], outside: [0.9, 0, 0], above: [0.5, 0.25, 0], below: [0.5, -0.25, 0], core: [0.58, 0, 0] };
    const names = Object.keys(probes);
    const ps = new ParticleSystem(e, { label: 'ring', capacity: 64,
      emitters: names.map((n, i) => ({ id: n, shape: 'point', center: probes[n], life: 100, color: [i, 0, 0, 1] })),
      rules: [{ rule: 'vortexRing', ...ring, mode: 'flow' }] });
    const dt = 0.002;
    await run(e, ps, 1, { dt, emit: names.map((n) => [1, n]) });
    let alive = await ps.readAlive();
    const byName = {}; for (let i = 0; i < alive.count; i++) byName[names[Math.round(field(alive, i, 8))]] = pos(alive, i);
    // one step of flow is a midpoint step through the Biot–Savart field: compare with the CPU mirror
    for (const n of names) {
      const want = vortexRingStep(probes[n], ring, dt), v = vortexRingVelocity(probes[n], ring);
      const err = Math.hypot(...byName[n].map((x, j) => x - want[j])) / Math.max(Math.hypot(...v) * dt, 1e-9);
      assert(err < 0.01, `${n}: GPU step ${byName[n].map((x) => x.toFixed(5))} vs CPU ${want.map((x) => x.toFixed(5))}`);
    }
    const vel = (n) => byName[n].map((x, j) => (x - probes[n][j]) / dt);
    assert(vel('axis')[1] > 0, 'fluid in the middle of the ring must move along +axis');
    assert(vel('outside')[1] < 0, 'fluid outside the ring must move back along -axis');
    assert(vel('above')[0] > 0 && vel('below')[0] < 0, 'ahead of the ring fluid spreads out, behind it closes in');
    // keep going: the particle inside the core goes round it, first back (-axis), then inward; the same Euler steps on
    // the CPU land in the same place
    let cpu = byName.core.slice();
    for (let s = 0; s < 6; s++) cpu = vortexRingStep(cpu, ring, 0.01);
    await run(e, ps, 6, { dt: 0.01 });
    alive = await ps.readAlive();
    for (let i = 0; i < alive.count; i++) byName[names[Math.round(field(alive, i, 8))]] = pos(alive, i);
    const c = byName.core;
    const angle0 = Math.atan2(probes.core[1], probes.core[0] - 0.5), angle = Math.atan2(c[1], Math.hypot(c[0], c[2]) - 0.5);
    console.warn(`[smoke] vortex ring: the core particle turned from ${angle0.toFixed(2)} to ${angle.toFixed(2)} rad about the core (CPU ${Math.atan2(cpu[1], Math.hypot(cpu[0], cpu[2]) - 0.5).toFixed(2)})`);
    assert(Math.hypot(c[0] - cpu[0], c[1] - cpu[1], c[2] - cpu[2]) < 2e-3, `GPU ${c.map((x) => x.toFixed(4))} vs CPU ${cpu.map((x) => x.toFixed(4))} after six steps`);
    assert(angle < angle0 - 0.3 && angle > -Math.PI, `the core particle should turn clockwise in the (radial, axis) plane: ${angle0.toFixed(2)} → ${angle.toFixed(2)}`);
    await e.shaders.check();
  },

  async 'smoke: a birth palette yields only its colours, in its shares (random, weighted, noise, blended)'() {
    const pal = ['#ff2010', '#10c040', '#2040ff'], lin = pal.map((h) => hexToLinear(h));
    const nearest = (c) => { let best = 9, k = -1; lin.forEach((p, i) => { const d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]); if (d < best) { best = d; k = i; } }); return [k, best]; };
    // noise: a fine field (many independent features in the box) shows the shares, a coarse one the patches
    const cases = [
      { name: 'random', em: { palette: pal }, shares: [1 / 3, 1 / 3, 1 / 3], tol: 0.04 },
      { name: 'weighted', em: { palette: pal, paletteWeights: [8, 1, 1] }, shares: [0.8, 0.1, 0.1], tol: 0.03 },
      { name: 'noise shares', em: { palette: pal, paletteBy: 'noise', paletteScale: 40 }, shares: [1 / 3, 1 / 3, 1 / 3], tol: 0.04 },
      { name: 'noise patches', em: { palette: pal, paletteBy: 'noise', paletteScale: 1, paletteOffset: [3.1, 0.7, 5.3] }, shares: [1 / 3, 1 / 3, 1 / 3], tol: 0.25 },
    ];
    for (const cs of cases) {
      const e = await engine(8, 8);
      const ps = new ParticleSystem(e, { label: cs.name, capacity: 8192, emitters: [{ shape: 'box', extent: [2, 2, 2], life: 10, color: [1, 1, 1, 0.5], ...cs.em }] });
      await run(e, ps, 1, { emit: [[4000, 0]] });
      const alive = await ps.readAlive(8192);
      const count = [0, 0, 0];
      const picks = [];
      for (let i = 0; i < alive.count; i++) {
        const c = [field(alive, i, 8), field(alive, i, 9), field(alive, i, 10)];
        const [k, d] = nearest(c);
        assert(d < 1e-5, `${cs.name}: particle ${i} has colour ${c.map((x) => x.toFixed(4))}, not one of the palette`);
        assert(near(field(alive, i, 11), 0.5, 1e-6), `${cs.name}: alpha should come from the emitter colour: ${field(alive, i, 11)}`);
        count[k]++; picks.push([pos(alive, i), k]);
      }
      const shares = count.map((n) => n / alive.count);
      console.warn(`[smoke] palette ${cs.name}: shares ${shares.map((s) => s.toFixed(3)).join(' ')}`);
      shares.forEach((s, i) => assert(Math.abs(s - cs.shares[i]) < cs.tol, `${cs.name}: colour ${i} took ${s.toFixed(3)}, expected ${cs.shares[i].toFixed(3)}`));
      if (cs.name === 'noise patches') {
        // neighbours share a colour far more often than chance (about 1/3): the palette is laid over space
        let same = 0, pairs = 0;
        for (let i = 0; i < 1000; i++) for (let j = i + 1; j < picks.length; j++) {
          const a = picks[i][0], b = picks[j][0];
          if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.04) { pairs++; if (picks[i][1] === picks[j][1]) same++; }
        }
        console.warn(`[smoke] palette patches: ${same}/${pairs} close pairs share a colour`);
        assert(pairs > 20 && same / pairs > 0.8, `noise palette is not coherent in space: ${same}/${pairs} close pairs share a colour`);
      }
      await e.shaders.check();
    }
    // blended: colours lie on the segments between neighbours in the list (a gradient map), endpoints included
    const e = await engine(8, 8);
    const ps = new ParticleSystem(e, { label: 'blend', capacity: 4096, emitters: [{ shape: 'box', extent: [2, 2, 2], life: 10, palette: pal, paletteBy: 'noise', paletteBlend: 1 }] });
    await run(e, ps, 1, { emit: [[2000, 0]] });
    const alive = await ps.readAlive(4096);
    for (let i = 0; i < alive.count; i++) {
      const c = [field(alive, i, 8), field(alive, i, 9), field(alive, i, 10)];
      const onSeg = (p, q) => { let best = 9; for (let t = 0; t <= 1.0001; t += 0.001) best = Math.min(best, Math.hypot(...c.map((x, j) => x - (p[j] + (q[j] - p[j]) * t)))); return best; };
      assert(Math.min(onSeg(lin[0], lin[1]), onSeg(lin[1], lin[2])) < 2e-3, `blended colour ${c.map((x) => x.toFixed(3))} is off the gradient`);
    }
    await e.shaders.check();
  },

  async 'smoke: an inline rule with a \'#hex\' param compiles and paints the linear colour (documents pass hex through)'() {
    const e = await engine(8, 8);
    const ps = new ParticleSystem(e, { label: 'hexrule', capacity: 64, emitters: [{ shape: 'point', life: 10 }],
      rules: [{ id: 'paint', rule: { phase: 'update', params: { c0: '#7a3cc8', c1: '#22a0c0' }, wgsl: 'p.color = vec4f(mix(R.c0, R.c1, 0.25), 1.0);' }, c1: '#e0383a' }] });
    await run(e, ps, 2, { emit: [[4, 0]] });
    await e.shaders.check();
    const alive = await ps.readAlive();
    const a = hexToLinear('#7a3cc8'), b = hexToLinear('#e0383a'), want = a.map((x, i) => x + (b[i] - x) * 0.25);
    for (let i = 0; i < alive.count; i++) for (let k = 0; k < 3; k++) assert(near(field(alive, i, 8 + k), want[k], 1e-6), `colour ${[8, 9, 10].map((j) => field(alive, i, j))} vs ${want}`);
    ps.rule('paint', { c0: '#000000', c1: '#000000' });
    await run(e, ps, 1);
    const after = await ps.readAlive();
    assert(field(after, 0, 8) === 0 && field(after, 0, 10) === 0, 'a live #hex change did not reach the GPU');
  },

  async 'smoke: morph pulls a ball onto a cube within a millimetre, and a blend sits between the two shapes'() {
    const e = await engine(8, 8);
    const shapes = [{ sdf: 'sphere', radius: 0.5 }, { sdf: 'box', size: [0.8, 0.8, 0.8] }];
    const ps = new ParticleSystem(e, { label: 'morph', capacity: 8192,
      emitters: [{ shape: 'sphere', radius: 0.6, life: 100 }],
      rules: [{ rule: 'morph', shapes, blend: 1, band: [0, 0], strength: 25, damping: 5 }] });
    await run(e, ps, 40, { dt: 0.05, emit: [[5000, 0]] });
    let alive = await ps.readAlive(8192);
    let worst = 0, faces = 0;
    for (let i = 0; i < alive.count; i++) {
      const p = pos(alive, i); const d = Math.abs(shapeDistance(shapes[1], p)); worst = Math.max(worst, d);
      if (Math.max(...p.map(Math.abs)) > 0.39) faces++;
    }
    console.warn(`[smoke] morph to a cube: worst |distance| ${worst.toExponential(2)} over ${alive.count} particles`);
    assert(worst < 1e-3, `particles should sit on the cube's surface: worst distance ${worst}`);
    assert(faces === alive.count, 'every particle should be on a face');
    // halfway: the blended distance (half sphere, half cube) is zero within the same tolerance
    ps.rule('morph', { blend: 0.5 });
    await run(e, ps, 40, { dt: 0.05 });
    alive = await ps.readAlive(8192);
    worst = 0;
    for (let i = 0; i < alive.count; i++) { const p = pos(alive, i); worst = Math.max(worst, Math.abs(0.5 * shapeDistance(shapes[0], p) + 0.5 * shapeDistance(shapes[1], p))); }
    assert(worst < 1e-3, `halfway the particles should sit on the blended surface: worst ${worst}`);
    await e.shaders.check();
  },

  async 'smoke: morph with a volume band fills a shape: outside particles come in, inside ones stay put'() {
    const e = await engine(8, 8);
    const box = { sdf: 'box', size: [0.6, 0.6, 0.6] };
    const ps = new ParticleSystem(e, { label: 'fill', capacity: 8192, emitters: [{ shape: 'sphere', radius: 0.6, life: 100 }],
      rules: [{ rule: 'morph', shapes: [box], band: [-9, 0], strength: 25 }] });
    await run(e, ps, 1, { dt: 1e-6, emit: [[4000, 0]] });
    const before = await ps.readAlive(8192);
    await run(e, ps, 40, { dt: 0.05 });
    const after = await ps.readAlive(8192);
    // match particles by their random tag (misc.w)
    const tag = new Map(); for (let i = 0; i < before.count; i++) tag.set(field(before, i, 15), pos(before, i));
    let worstOut = 0, moved = 0, insideKept = 0;
    for (let i = 0; i < after.count; i++) {
      const p = pos(after, i), p0 = tag.get(field(after, i, 15));
      worstOut = Math.max(worstOut, shapeDistance(box, p));
      if (p0 && shapeDistance(box, p0) < -0.01) { insideKept++; if (Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]) > 1e-6) moved++; }
    }
    assert(worstOut < 1e-3, `a particle is still outside the cube by ${worstOut}`);
    assert(insideKept > 500 && moved === 0, `particles that started inside should stay put: ${moved} of ${insideKept} moved`);
    await e.shaders.check();
  },

  async 'smoke: shadow cost at 1M and 3M particles (prints the pass times)'() {
    for (const n of [1_000_000, 3_000_000]) {
      const e = await engine(380, 380);
      if (!e.profiler.enabled) { console.warn('[smoke] no timestamp queries: cost not measured'); return; }
      const ps = new ParticleSystem(e, { label: 'cost', capacity: n, size: 0.8, screenSpace: true, shade: 'smoke', blend: 'premultiplied', sort: 'depth', zrange: [0.3, 8],
        emitters: [{ shape: 'sphere', radius: 0.8, life: 100, color: [0.8, 0.8, 0.8, 0.035] }], rules: [{ rule: 'curlFlow', strength: 0.3, mix: 0.25 }],
        shadow: { light: [0.6, 0.8, -0.2], res: 256, slices: 16 } });
      const c = cam([0, 0.15, 3.2]);
      const sums = {}; let frames = 0;
      for (let f = 0; f < 24; f++) {
        const g = e.beginFrame({ frame: f, time: f / 12.5, dt: 0.08 }, c);
        if (f === 0) ps.emit(n);
        ps.step(g, { dt: 0.08, frame: f });
        const hdr = g.texture('hdr');
        g.pass('draw', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 0 } }] }, (pass) => ps.draw(pass));
        g.keep(hdr);
        e.endFrame(g);
        await e.device.queue.onSubmittedWorkDone();
        await new Promise((r) => setTimeout(r, 5));
        const last = e.profiler.last;
        if (f >= 8 && last && last['cost: shadow splat'] != null) { for (const [k, v] of Object.entries(last)) sums[k] = (sums[k] ?? 0) + v; frames++; }
      }
      assert(frames > 4, 'no profiler frames');
      const ms = (k) => (sums[k] ?? 0) / frames;
      const shadow = ms('cost: shadow fit') + ms('cost: shadow splat') + ms('cost: shadow integrate');
      console.warn(`[smoke] ${n / 1e6}M particles: shadow fit ${ms('cost: shadow fit').toFixed(3)} + splat ${ms('cost: shadow splat').toFixed(3)} + integrate ${ms('cost: shadow integrate').toFixed(3)} = ${shadow.toFixed(3)} ms; ` +
        `simulate ${ms('cost: simulate').toFixed(3)}, draw ${ms('draw').toFixed(3)}, frame ${ms('gpuTotal').toFixed(3)} ms`);
      assert(shadow < 6, `the shadow costs ${shadow.toFixed(2)} ms at ${n} particles`);
      await e.shaders.check();
    }
  },
};
