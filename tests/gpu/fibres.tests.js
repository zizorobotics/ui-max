// Fibrous dust: the streak draw (fibres along the real motion, exact sub-pixel coverage), the shadow's grain and thin.
// Every test proves a number: ink in pixels², a length, a direction, a transmittance, a share of lit grains.
import { ParticleSystem } from '../../lib/engine/index.js';
import { Camera } from '../../lib/engine/camera.js';
import { streakInk } from '../../lib/engine/rules.js';
import { engine, assert, near } from './harness.js';

// n frames of one system drawn additively over black; the hdr of frame readAt comes back raw
async function run(e, ps, frames, { dt = 0.1, emit = null, camera = null, readAt = -1 } = {}) {
  let rb = null;
  for (let f = 0; f < frames; f++) {
    const g = e.beginFrame({ frame: f, time: f * dt, dt }, camera);
    if (emit && f === 0) for (const [n, which] of emit) ps.emit(n, which);
    ps.step(g, { dt, frame: f });
    const hdr = g.texture('hdr');
    g.pass('draw', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 0 } }] }, (pass) => ps.draw(pass));
    g.keep(hdr);
    if (f === readAt) { g.pin(hdr); rb = e.readback(hdr, { raw: true }); }
    e.endFrame(g);
  }
  await e.device.queue.onSubmittedWorkDone();
  return rb ? await rb : null;
}
const cam = (eye, target = [0, 0, 0], fov = 50) => { const c = new Camera({ fov }); c.lookAt(eye, target); return c; };
function project(c, p, w, h) {
  c.update(w / h);
  const m = c.viewProj, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], ww = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [(x / ww * 0.5 + 0.5) * w, (0.5 - y / ww * 0.5) * h];
}
// the z = 0 plane seen from a camera on the z axis: pixel (x right, y down) ↔ world, exactly linear
function plane(c, w, h) {
  const o = project(c, [0, 0, 0], w, h), ex = project(c, [1, 0, 0], w, h), ey = project(c, [0, 1, 0], w, h);
  const kx = ex[0] - o[0], ky = o[1] - ey[1];
  return { px: kx, world: (x, y) => [(x - o[0]) / kx, (o[1] - y) / ky, 0], pixel: (p) => project(c, p, w, h) };
}
const at = (rb, x, y, ch = 0) => rb.data[(Math.floor(y) * rb.width + Math.floor(x)) * 4 + ch];
// red summed over a window, with its centroid and spread (pixel centres at +0.5)
function blob(rb, x0, y0, x1, y1) {
  let s = 0, sx = 0, sy = 0, sxx = 0, syy = 0;
  for (let y = Math.max(0, y0); y < Math.min(rb.height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(rb.width, x1); x++) {
    const v = at(rb, x, y); s += v; sx += v * (x + 0.5); sy += v * (y + 0.5); sxx += v * (x + 0.5) ** 2; syy += v * (y + 0.5) ** 2;
  }
  const cx = sx / s, cy = sy / s;
  return { ink: s, cx, cy, sdx: Math.sqrt(Math.max(sxx / s - cx * cx, 0)), sdy: Math.sqrt(Math.max(syy / s - cy * cy, 0)) };
}
// one white streak particle per emitter at a world point, opaque, additive: the image's red is exactly its coverage
const dot = (id, center, extra = {}) => ({ id, shape: 'point', center, life: 100, color: [1, 1, 1, 1], ...extra });

export const tests = {
  async 'fibres: a sub-pixel dot lays down its true ink (πh²) at any sub-pixel position and size'() {
    const W = 96, c = cam([0, 0, 2]), P = plane(c, W, W);
    const sizes = [0.05, 0.2, 0.45, 1.2], offs = [[0.5, 0.5], [0.0, 0.0], [0.27, 0.81], [0.75, 0.1]];
    const emitters = [], where = [];
    sizes.forEach((h, i) => offs.forEach(([ox, oy], j) => {
      const x = 12 + j * 22 + ox, y = 12 + i * 22 + oy;
      emitters.push(dot(`d${i}${j}`, P.world(x, y), { sizeRange: h })); where.push({ x, y, h });
    }));
    const e = await engine(W, W);
    const ps = new ParticleSystem(e, { label: 'dots', capacity: 64, size: 1, screenSpace: true, shade: 'square', blend: 'additive',
      mode: 'streak', streak: { min: 0, max: 0 }, emitters });
    const rb = await run(e, ps, 2, { emit: emitters.map((em) => [1, em.id]), camera: c, readAt: 1 });
    const errs = [];
    for (const { x, y, h } of where) {
      const b = blob(rb, Math.floor(x) - 9, Math.floor(y) - 9, Math.floor(x) + 10, Math.floor(y) + 10);
      const want = streakInk({ half: h }).area;
      errs.push(`h ${h} at +${(x % 1).toFixed(2)},+${(y % 1).toFixed(2)}: ${b.ink.toFixed(5)} / ${want.toFixed(5)}`);
      assert(near(b.ink / want, 1, 0.006), `a dot of half-width ${h} px laid ${b.ink} px² of ink; its area is ${want} (${errs.at(-1)})`);
      assert(near(b.cx, x, 0.02) && near(b.cy, y, 0.02), `the dot's ink centres at ${b.cx.toFixed(3)},${b.cy.toFixed(3)}, not ${x},${y}`);
    }
    console.warn(`[fibres] dot ink / area: ${errs.slice(0, 8).join('; ')} …`);
    await e.shaders.check();
  },

  async 'fibres: a moving particle draws a streak from where it was to where it is: length, place, direction, ink'() {
    // speed 1.5 world/s at dt 0.1 → 0.15 world a frame, straight right; half-width 0.5 px, a fibre (blur 0)
    const W = 96, c = cam([0, 0, 2]), P = plane(c, W, W);
    const e = await engine(W, W);
    const start = P.world(30.5, 48.5);
    const ps = new ParticleSystem(e, { label: 'mover', capacity: 16, size: 0.5, screenSpace: true, shade: 'square', blend: 'additive',
      mode: 'streak', streak: { shutter: 1, min: 0, max: 64, blur: 0, soft: 0 },
      emitters: [dot('m', start, { velocity: 'direction', dir: [1, 0, 0], speed: [1.5, 1.5] })] });
    const rb = await run(e, ps, 2, { emit: [[1, 'm']], camera: c, readAt: 1 });
    // frame 0 moved it one step, frame 1 a second: the streak runs from x after one step to x after two
    const a = P.pixel([start[0] + 0.15, start[1], 0])[0], b = P.pixel([start[0] + 0.3, start[1], 0])[0], len = b - a;
    const s = blob(rb, 0, 30, W, 66);
    const want = streakInk({ half: 0.5, len, soft: 0 }).area;
    console.warn(`[fibres] streak: ${len.toFixed(2)} px from ${a.toFixed(2)} to ${b.toFixed(2)}; centroid ${s.cx.toFixed(3)} (want ${((a + b) / 2).toFixed(3)}), spread x ${s.sdx.toFixed(2)} y ${s.sdy.toFixed(2)}, ink ${s.ink.toFixed(3)} (want ${want.toFixed(3)})`);
    assert(len > 6, `the test needs a long step: ${len}`);
    assert(near(s.cx, (a + b) / 2, 0.05), `the streak should centre between where it was and where it is: ${s.cx} vs ${(a + b) / 2}`);
    assert(near(s.cy, 48.5, 0.02), `the streak should stay on its row: ${s.cy}`);
    // a uniform segment of length L smoothed by σ: spread² = L²/12 + spread of the cap and smoothing (< 1 px²)
    assert(s.sdx > 0.9 * len / Math.sqrt(12) && s.sdx < len / Math.sqrt(12) + 0.6, `spread along the motion ${s.sdx} for a ${len} px streak`);
    // across: a strip of half-width h smoothed by the 0.6 px filter spreads √(0.36 + h²/3)
    assert(near(s.sdy, Math.sqrt(0.36 + 0.25 / 3), 0.02), `a half-pixel fibre should stay thin across: spread ${s.sdy}`);
    assert(near(s.ink / want, 1, 0.006), `a fibre lays 2hL + πh²: ${s.ink} vs ${want}`);
  },

  async 'fibres: dust moved by a rule (not its velocity) streaks along that motion; a still particle takes min along its velocity'() {
    const W = 96, c = cam([0, 0, 2]), P = plane(c, W, W);
    const e = await engine(W, W);
    // flowed: a rule moves the position straight up and keeps the velocity 0 (as vortexRing's flow mode and morph do);
    // still: never moves, velocity along +x and down-left-ish; min 8 gives it a fibre along that velocity on screen
    // (its speed is so small that it moves under a thousandth of a pixel: the direction comes from the velocity)
    const ps = new ParticleSystem(e, { label: 'flowed', capacity: 16, size: 0.5, screenSpace: true, shade: 'square', blend: 'additive',
      mode: 'streak', streak: { min: 8, max: 64, soft: 0 }, kinds: ['flowed', 'still'],
      emitters: [dot('flowed', P.world(24.5, 60.5), { kind: 'flowed' }),
        dot('still', P.world(70.5, 30.5), { kind: 'still', velocity: 'direction', dir: [1, -1, 0], speed: [1e-7, 1e-7] })],
      rules: [{ only: 'flowed', rule: { phase: 'post', params: { v: 2 }, wgsl: 'p.pos.y += R.v * dt; p.vel = vec3f(0.0);' } }] });
    const rb = await run(e, ps, 2, { emit: [[1, 'flowed'], [1, 'still']], camera: c, readAt: 1 });
    const f = blob(rb, 0, 0, 48, W);
    const lenUp = 0.2 * P.px;
    assert(lenUp > 9, `the rule's step should beat min: ${lenUp}`);
    console.warn(`[fibres] flowed: spread x ${f.sdx.toFixed(2)} y ${f.sdy.toFixed(2)} (a ${lenUp.toFixed(2)} px step up)`);
    assert(f.sdy > 0.9 * lenUp / Math.sqrt(12) && near(f.sdx, Math.sqrt(0.36 + 0.25 / 3), 0.02), `a rule-moved particle should streak along its motion (up): spread x ${f.sdx}, y ${f.sdy}`);
    // the still particle: 8 px along (1, −1) in the world is up-right on screen, so x and y spread equally
    const s = blob(rb, 48, 0, W, W);
    console.warn(`[fibres] still with min 8: spread x ${s.sdx.toFixed(2)} y ${s.sdy.toFixed(2)}, ink ${s.ink.toFixed(3)}`);
    assert(near(s.sdx, s.sdy, 0.15) && s.sdx > 1.6, `a still particle should draw min along its velocity, diagonal: ${s.sdx}, ${s.sdy}`);
    await e.shaders.check();
  },

  async 'fibres: min, max and shutter set the length; blur 1 keeps a dot\'s ink however long the streak'() {
    const W = 96, c = cam([0, 0, 2]), P = plane(c, W, W);
    const inkOf = async (streak, speed) => {
      const e = await engine(W, W);
      const ps = new ParticleSystem(e, { label: 'len', capacity: 16, size: 0.6, screenSpace: true, shade: 'square', blend: 'additive',
        mode: 'streak', streak: { soft: 0, ...streak },
        emitters: [dot('m', P.world(20.5, 48.5), { velocity: 'direction', dir: [1, 0, 0], speed: [speed, speed] })] });
      const rb = await run(e, ps, 2, { emit: [[1, 'm']], camera: c, readAt: 1 });
      return blob(rb, 0, 30, W, 66).ink;
    };
    const step = 0.1 * P.px;   // pixels a frame at speed 1
    const cases = [
      [{ min: 0, max: 64 }, 2, 2 * step, 'free'],
      [{ min: 0, max: 5 }, 2, 5, 'held to max'],
      [{ min: 9, max: 64 }, 0.2, 9, 'raised to min'],
      [{ min: 0, max: 64, shutter: 0.5 }, 2, step, 'half shutter'],
    ];
    for (const [streak, speed, len, what] of cases) {
      const ink = await inkOf(streak, speed), want = streakInk({ half: 0.6, len, soft: 0 }).area;
      console.warn(`[fibres] ${what}: ink ${ink.toFixed(3)} for ${len.toFixed(2)} px (want ${want.toFixed(3)})`);
      assert(near(ink / want, 1, 0.008), `${what}: ink ${ink} should be ${want} (a ${len} px fibre)`);
    }
    const blurred = await inkOf({ min: 0, max: 64, blur: 1 }, 2), dotInk = streakInk({ half: 0.6, len: 2 * step, soft: 0, blur: 1 }).area;
    assert(near(blurred / dotInk, 1, 0.008) && near(dotInk, Math.PI * 0.36, 1e-9), `motion blur should keep the dot's ink: ${blurred} vs ${dotInk}`);
  },

  async 'fibres: the shadow casts a streak\'s true ink: dust behind a slab of fibres gets exp(−τ)'() {
    // 120k dark fibres (world half-width 0.006, held to 6 px by min = max) in a 0.6 × 0.6 slab under a straight-down light
    const e = await engine(128, 128);
    const N = 120_000, alpha = 0.004, size = 0.006, L = 6, area = 0.6 * 0.6;
    const c = cam([0, 0, 2]), P = plane(c, 128, 128), wpp = 1 / P.px;
    // the fibres lie at depth 2 ± 0.3: their pixel half-width and pixel length change with depth, so average the ink
    let A = 0; const K = 400;
    for (let i = 0; i < K; i++) { const z = -0.3 + 0.6 * (i + 0.5) / K, w = 2 - z, k = w / 2; const hp = size / (wpp * k); A += streakInk({ half: hp, len: L, soft: 0.25 }).area * (wpp * k) ** 2 / K; }
    const tauExpected = N * alpha * A / area;
    // probes on pixel centres (the same coverage at the pixel each is read at): one above the slab, five below, far
    // enough apart that no probe's 6 px streak reaches another's pixel
    const top = [44.5, 30.5], below = [[50.5, 96.5], [64.5, 96.5], [78.5, 96.5], [57.5, 108.5], [71.5, 108.5]];
    const ps = new ParticleSystem(e, { label: 'slab', capacity: N + 16, size, shade: 'square', blend: 'additive',
      mode: 'streak', streak: { min: L, max: L },
      emitters: [{ id: 'slab', shape: 'box', extent: [0.6, 0.02, 0.6], life: 10, color: [0, 0, 0, alpha] },
        dot('top', P.world(...top), { color: [1, 1, 1, 1e-6], sizeRange: 3 }),
        ...below.map((p, i) => dot(`below${i}`, P.world(...p), { color: [1, 1, 1, 1e-6], sizeRange: 3 }))],
      shadow: { light: [0, 1, 0], res: 64, slices: 16, absorb: 1, ambient: 0, intensity: 1 } });
    const rb = await run(e, ps, 2, { emit: [[N, 'slab'], [1, 'top'], ...below.map((p, i) => [1, `below${i}`])], camera: c, readAt: 1 });
    const lit = at(rb, ...top);
    const ratio = below.map((p) => at(rb, ...p) / lit).reduce((a, b) => a + b, 0) / below.length;
    const expected = Math.exp(-tauExpected);
    // the map itself: transmittance out the back over the middle columns (the slab covers them all)
    const map = await ps.readShadow(), r = map.res;
    let tb = 0, nb = 0;
    for (let y = Math.floor(r * 0.35); y < r * 0.65; y++) for (let x = Math.floor(r * 0.35); x < r * 0.65; x++) { tb += map.T[x + y * r + (map.layers - 1) * r * r]; nb++; }
    console.warn(`[fibres] slab of fibres: tau expected ${tauExpected.toFixed(3)}, T expected ${expected.toFixed(3)}, probes ${ratio.toFixed(3)}, the map's back ${(tb / nb).toFixed(3)}`);
    assert(near(ratio, expected, 0.03), `under the slab of fibres: ${ratio.toFixed(3)}, expected exp(-${tauExpected.toFixed(3)}) = ${expected.toFixed(3)}`);
    assert(near(tb / nb, expected, 0.02), `the map's transmittance out the back: ${(tb / nb).toFixed(3)}, expected ${expected.toFixed(3)}`);
    await e.shaders.check();
  },

  async 'fibres: grain keeps the mean light under a slab and turns it into lit and dark grains in that share'() {
    // a slab of dark dust (sprites: the grain is the shadow's, any draw) over a 10 × 10 grid of probes on pixel centres,
    // all from one raw emit: k < N the slab, then the lit probe above it, then the grid below
    const W = 128, c = cam([0, 0, 2]), P = plane(c, W, W);
    const N = 200_000, alpha = 0.01, size = 0.01;
    const top = P.world(40.5, 30.5), g0 = P.world(52.5, 76.5), step = 3 / P.px;
    const f = (v) => v.toFixed(7);
    const emit = /* wgsl */ `
fn emit(k: u32, r: vec3f, r2: vec3f) -> Particle {
  var p: Particle;
  p.life = 100.0; p.vel = vec3f(0.0); p.misc = vec4f(1.0, 1.0, 0.0, r2.y); p.aux = vec4f(0.0, 0.0, 0.0, 1.0);
  if (k < ${N}u) { p.pos = (r - 0.5) * vec3f(0.6, 0.02, 0.6); p.color = vec4f(0.0, 0.0, 0.0, ${alpha}); return p; }
  let j = k - ${N}u;
  if (j == 0u) { p.pos = vec3f(${f(top[0])}, ${f(top[1])}, 0.0); }
  else { let i = j - 1u; p.pos = vec3f(${f(g0[0])} + f32(i % 10u) * ${f(step)}, ${f(g0[1])} - f32(i / 10u) * ${f(step)}, 0.0); }
  p.color = vec4f(1.0, 1.0, 1.0, 1e-6); p.misc.y = 1.5;
  return p;
}`;
    const results = {};
    for (const grain of [0, 1]) {
      const e = await engine(W, W);
      const ps = new ParticleSystem(e, { label: `grain${grain}`, capacity: N + 128, size, shade: 'square', blend: 'additive', emit,
        shadow: { light: [0, 1, 0], res: 64, slices: 16, absorb: 1, ambient: 0, intensity: 1, grain } });
      const rb = await run(e, ps, 2, { emit: [[N + 101, 0]], camera: c, readAt: 1 });
      const lit = at(rb, 40.5, 30.5);
      results[grain] = Array.from({ length: 100 }, (_, i) => at(rb, 52.5 + (i % 10) * 3, 76.5 + Math.floor(i / 10) * 3) / lit);
      await e.shaders.check();
    }
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const T = mean(results[0]), litShare = results[1].filter((v) => v > 0.5).length / results[1].length;
    const bimodal = results[1].every((v) => v > 0.97 || v < 0.03);
    console.warn(`[fibres] grain 0: every probe ≈ ${T.toFixed(3)} (spread ${Math.max(...results[0]) - Math.min(...results[0])}); grain 1: ${(litShare * 100).toFixed(0)} % lit, mean ${mean(results[1]).toFixed(3)}, all lit or dark: ${bimodal}`);
    assert(T > 0.1 && T < 0.6, `the slab should cast a half shadow: T ${T}`);
    assert(Math.max(...results[0]) - Math.min(...results[0]) < 0.05, 'without grain every probe gets the same light');
    assert(bimodal, `with grain 1 every probe is either lit or dark: ${results[1].map((v) => v.toFixed(2)).join(' ')}`);
    assert(near(litShare, T, 0.1), `the share of lit probes ${litShare} should be T ${T.toFixed(3)} (100 probes: ±0.1 is 2.5σ)`);
  },

  async 'fibres: thin fades dust that is thin against the cloud and keeps the dense part'() {
    // a dense ball (left) and a sparse one (right) of the same size, lit evenly (absorb 0); brightness with thin 0.5 vs 0
    const W = 96, c = cam([0, 0, 2]);
    const sums = {};
    for (const thin of [0, 0.5]) {
      const e = await engine(W, W);
      const ps = new ParticleSystem(e, { label: `thin${thin}`, capacity: 210_000, size: 1, screenSpace: true, shade: 'square', blend: 'additive',
        emitters: [{ id: 'dense', shape: 'sphere', center: [-0.4, 0, 0], radius: 0.2, life: 10, color: [1, 1, 1, 0.002] },
          { id: 'sparse', shape: 'sphere', center: [0.4, 0, 0], radius: 0.2, life: 10, color: [1, 1, 1, 0.002] }],
        shadow: { light: [0, 1, 0], res: 64, slices: 16, absorb: 0, ambient: 0, intensity: 1, thin } });
      const rb = await run(e, ps, 2, { emit: [[200_000, 'dense'], [2_000, 'sparse']], camera: c, readAt: 1 });
      let l = 0, r = 0;
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { if (x < W / 2) l += at(rb, x, y); else r += at(rb, x, y); }
      sums[thin] = { l, r };
      await e.shaders.check();
    }
    const keepDense = sums[0.5].l / sums[0].l, keepSparse = sums[0.5].r / sums[0].r;
    console.warn(`[fibres] thin 0.5 keeps ${(keepDense * 100).toFixed(1)} % of the dense ball and ${(keepSparse * 100).toFixed(2)} % of the sparse one`);
    assert(keepDense > 0.75, `the dense ball should keep most of its dust: ${keepDense}`);
    assert(keepSparse < 0.05, `the sparse ball (1 % of the density) should fade out: ${keepSparse}`);
  },

  async 'fibres: the shadow map of moving streaks is bit-identical across runs'() {
    const maps = [];
    for (let k = 0; k < 2; k++) {
      const e = await engine(48, 48);
      const ps = new ParticleSystem(e, { label: 'det', capacity: 80_000, size: 0.5, screenSpace: true, shade: 'smoke', blend: 'premultiplied', sort: 'depth',
        mode: 'streak', streak: { min: 1, max: 9 }, emitters: [{ shape: 'sphere', radius: 0.5, life: 10, color: [1, 1, 1, 0.1] }],
        rules: [{ rule: 'curlFlow', strength: 1, mix: 0.5 }], shadow: { light: [0.3, 1, 0.2], res: 32, slices: 8, absorb: 1, grain: 0.5, thin: 0.3 } });
      await run(e, ps, 4, { emit: [[80_000, 0]], camera: cam([0, 0, 2]) });
      maps.push(await ps.readShadow());
      await e.shaders.check();
    }
    let lo = 1; for (const v of maps[0].T) lo = Math.min(lo, v);
    assert(lo < 0.2, `the ball should cast a real shadow: min T ${lo}`);
    for (let i = 0; i < maps[0].T.length; i++) if (maps[0].T[i] !== maps[1].T[i]) throw new Error(`two identical runs differ at ${i}: ${maps[0].T[i]} vs ${maps[1].T[i]}`);
  },

  async 'fibres: streak numbers change live without a rebuild, and bad ones fail with the names'() {
    const W = 64, c = cam([0, 0, 2]), P = plane(c, W, W);
    const e = await engine(W, W);
    const ps = new ParticleSystem(e, { label: 'live', capacity: 16, size: 0.6, screenSpace: true, shade: 'square', blend: 'additive',
      mode: 'streak', streak: { min: 2, max: 2, soft: 0 }, emitters: [dot('d', P.world(20.5, 32.5))] });
    const a = blob(await run(e, ps, 2, { emit: [[1, 'd']], camera: c, readAt: 1 }), 0, 0, W, W).ink;
    const pipelines = e.shaders.compute.size + e.shaders.render.size;
    ps.rule('streak', { min: 12, max: 12 });
    const b = blob(await run(e, ps, 2, { camera: c, readAt: 1 }), 0, 0, W, W).ink;
    assert(near(a / streakInk({ half: 0.6, len: 2, soft: 0 }).area, 1, 0.01) && near(b / streakInk({ half: 0.6, len: 12, soft: 0 }).area, 1, 0.01), `ink should follow the live length: ${a}, ${b}`);
    assert(e.shaders.compute.size + e.shaders.render.size === pipelines, 'a live streak change must not build a pipeline');
    const fails = (fn, re) => { try { fn(); } catch (err) { assert(re.test(err.message), `wrong message: ${err.message}`); return; } throw new Error(`should have thrown ${re}`); };
    fails(() => ps.rule('streak', { length: 3 }), /unknown number "length".*shutter, min, max, blur, soft/);
    fails(() => ps.rule('streak', { max: -1 }), /max must be a number ≥ 0/);
    fails(() => new ParticleSystem(e, { label: 'x', capacity: 8, streak: { min: 2 } }), /streak numbers draw only with mode: 'streak'/);
    await e.shaders.check();
  },

  async 'fibres: cost of 1M and 4M streaks with shadow, grain and thin (prints the pass times)'() {
    for (const n of [1_000_000, 4_000_000]) {
      const e = await engine(380, 380);
      if (!e.profiler.enabled) { console.warn('[fibres] no timestamp queries: cost not measured'); return; }
      const ps = new ParticleSystem(e, { label: 'cost', capacity: n, size: 0.35, screenSpace: true, shade: 'smoke', blend: 'premultiplied', sort: 'depth', zrange: [0.3, 8],
        mode: 'streak', streak: { min: 1, max: 8 }, emitters: [{ shape: 'sphere', radius: 0.8, life: 100, color: [0.8, 0.8, 0.8, 0.05] }],
        rules: [{ rule: 'curlFlow', strength: 0.3, mix: 0.25 }], shadow: { light: [0.6, 0.8, -0.2], res: 256, slices: 24, absorb: 1, grain: 0.6, thin: 0.5 } });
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
      console.warn(`[fibres] ${n / 1e6}M streaks: draw ${ms('draw').toFixed(3)} ms, shadow ${shadow.toFixed(3)} ms (splat ${ms('cost: shadow splat').toFixed(3)}), simulate ${ms('cost: simulate').toFixed(3)}, frame ${ms('gpuTotal').toFixed(3)} ms`);
      assert(ms('gpuTotal') < 13, `a 380² frame of ${n} streaks should fit the master budget (13 ms): ${ms('gpuTotal').toFixed(2)} ms`);
      await e.shaders.check();
    }
  },
};
