// drag, ssao and pixelScale (lib/engine/looks.js). Every name carries "finish" (node tools/test-gpu.mjs --module finish).
import { engine, assert, near, texel } from './harness.js';
import { Camera, mat4 } from '../../lib/engine/index.js';

const looks = () => import('../../lib/engine/looks.js');
const post = () => import('../../lib/engine/post.js');

// draw `fs` into an rgba16float source of w × h, run fx(graph, src, extra handles), read the result (and the source) back raw.
// layers: { name: fs } are drawn first and handed to fx as its third argument
async function run(e, { w = 64, h = 64, fs, fx, layers = {}, frame = 0, camera = null }) {
  const { screenPass } = await post();
  const g = e.beginFrame({ frame, time: 0, seed: 0 }, camera, { offscreen: true, width: w, height: h });
  const src = g.texture('src', { width: w, height: h });
  screenPass(g, { name: 'src', out: src, fs });
  const extra = {};
  for (const [n, lfs] of Object.entries(layers)) { extra[n] = g.texture(n, { width: w, height: h }); screenPass(g, { name: n, out: extra[n], fs: lfs }); }
  const out = fx(g, src, extra);
  g.pin(out); g.pin(src);
  const rb = e.readback(out, { raw: true }), sb = e.readback(src, { raw: true });
  g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
  e.endFrame(g);
  await e.shaders.check();
  return { out: await rb, src: await sb, same: out === src };
}
const FS = (body) => `@fragment fn fs(i: VSOut) -> @location(0) vec4f { let x = i.pos.x; let y = i.pos.y; ${body} }`;
const luma = (t) => 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
// the brightness-weighted centre of a readback (channel r)
function centroid(rb, x0 = 0, y0 = 0, x1 = rb.width, y1 = rb.height) {
  let m = 0, mx = 0, my = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = texel(rb, x, y)[0]; m += v; mx += v * (x + 0.5); my += v * (y + 0.5); }
  return { m, x: mx / m, y: my / m };
}
const key = (t) => `${t[0]},${t[1]},${t[2]},${t[3]}`;
// colour noise: five fixed colours picked per pixel (palette tests) or a smooth-free random field
const FIVE = FS(`let k = u32(hash12(floor(i.pos.xy) * 1.37 + 0.5) * 5.0);
  var c = vec3f(0.9, 0.1, 0.1);
  if (k == 1u) { c = vec3f(0.1, 0.8, 0.2); } if (k == 2u) { c = vec3f(0.1, 0.2, 0.9); } if (k == 3u) { c = vec3f(1.0, 0.9, 0.1); } if (k >= 4u) { c = vec3f(0.05, 0.05, 0.05); }
  return vec4f(c, 1.0);`);
const NOISE = FS('return vec4f(hash22(floor(i.pos.xy) + 0.31), hash12(floor(i.pos.xy) * 1.7 + 9.1), 1.0);');

export const tests = {
  async 'finish: drag mean carries a bright column along the angle by the asked length, nothing upstream, every row alike'() {
    const e = await engine(128, 64);
    const { drag } = await looks();
    const L = 16;
    // angle 0: to the right
    const { out } = await run(e, { w: 128, h: 64, fs: FS('return vec4f(vec3f(select(0.0, 1.0, x >= 20.0 && x < 24.0)), 1.0);'), fx: (g, s) => drag(g, s, { mode: 'mean', angle: 0, length: L }) });
    const c = centroid(out, 0, 32, 128, 33);
    let up = 0; for (let x = 0; x < 20; x++) up = Math.max(up, texel(out, x, 32)[0]);
    assert(up < 1e-3, `nothing is carried upstream of the column: max ${up}`);
    assert(Math.abs(c.x - 22 - L) <= 0.06 * L + 0.5, `the smear's centre sits ${(c.x - 22).toFixed(2)} px downstream, asked ${L}`);
    assert(near(c.m, 4, 0.05), `the column's light is conserved along the drag: ${c.m.toFixed(3)} of 4`);
    for (let y = 0; y < 64; y += 9) for (let x = 0; x < 128; x += 3) assert(near(texel(out, x, y)[0], texel(out, x, 32)[0], 2e-3), `rows differ at ${x},${y}`);
    // angle 180: to the left
    const left = (await run(e, { w: 128, h: 64, fs: FS('return vec4f(vec3f(select(0.0, 1.0, x >= 100.0 && x < 104.0)), 1.0);'), fx: (g, s) => drag(g, s, { mode: 'mean', angle: 180, length: L }) })).out;
    const cl = centroid(left, 0, 20, 128, 21);
    assert(Math.abs(102 - cl.x - L) <= 0.06 * L + 0.5, `angle 180 carries left: ${(102 - cl.x).toFixed(2)} px`);
    for (let x = 104; x < 128; x++) assert(texel(left, x, 20)[0] < 1e-3, `nothing right of a leftward drag (x ${x})`);
    // angle 90: up (a horizontal bar, smeared to smaller y)
    const upOut = (await run(e, { w: 64, h: 128, fs: FS('return vec4f(vec3f(select(0.0, 1.0, y >= 100.0 && y < 104.0)), 1.0);'), fx: (g, s) => drag(g, s, { mode: 'mean', angle: 90, length: L }) })).out;
    const cu = centroid(upOut, 30, 0, 31, 128);
    assert(Math.abs(102 - cu.y - L) <= 0.06 * L + 0.5, `angle 90 carries up: ${(102 - cu.y).toFixed(2)} px`);
    // angle 45: a dot moves up and right by L / √2 on each axis
    const diag = (await run(e, { w: 128, h: 128, fs: FS('return vec4f(vec3f(select(0.0, 1.0, x >= 30.0 && x < 34.0 && y >= 90.0 && y < 94.0)), 1.0);'), fx: (g, s) => drag(g, s, { mode: 'mean', angle: 45, length: L }) })).out;
    const cd = centroid(diag), dx = cd.x - 32, dy = 92 - cd.y, len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) * 180 / Math.PI;
    assert(Math.abs(len - L) <= 0.06 * L + 0.7 && Math.abs(ang - 45) < 3, `angle 45: carried ${len.toFixed(2)} px at ${ang.toFixed(1)}°`);
  },

  async 'finish: drag random spreads a column by the asked length, never upstream, and keeps the palette exactly'() {
    const e = await engine(128, 512);
    const { drag } = await looks();
    const L = 16;
    const { out } = await run(e, { w: 128, h: 512, fs: FS('return vec4f(vec3f(select(0.0, 1.0, x >= 16.0 && x < 20.0)), 1.0);'), fx: (g, s) => drag(g, s, { mode: 'random', angle: 0, length: L }) });
    const c = centroid(out);
    let up = 0; const vals = new Set();
    for (let y = 0; y < 512; y++) for (let x = 0; x < 128; x++) { const v = texel(out, x, y)[0]; vals.add(v); if (x < 16) up = Math.max(up, v); }
    assert(up === 0, `nothing upstream of the column: ${up}`);
    assert(Math.abs(c.x - 18 - L) <= 0.1 * L, `pickups land ${(c.x - 18).toFixed(2)} px downstream on average, asked ${L}`);
    assert(vals.size === 2 && vals.has(0) && vals.has(1), `only the source's two values: ${[...vals].slice(0, 6)}`);
    // five colours in, the same five colours out, each pixel exactly one of them
    const five = await run(e, { w: 128, h: 128, fs: FIVE, fx: (g, s) => drag(g, s, { mode: 'random', angle: 30, length: 24, jitter: 3, grain: 2 }) });
    const pal = new Set(); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) pal.add(key(texel(five.src, x, y)));
    let moved = 0;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const k = key(texel(five.out, x, y)); assert(pal.has(k), `pixel ${x},${y} is ${k}, not a source colour`); if (k !== key(texel(five.src, x, y))) moved++; }
    assert(pal.size === 5 && moved > 128 * 128 * 0.5, `five colours (${pal.size}), most pixels carried (${moved})`);
  },

  async 'finish: a mean drag keeps the mean (wrap), and wrap keeps the upstream edge fed'() {
    const e = await engine(96, 96);
    const { drag } = await looks();
    const r = await run(e, { w: 96, h: 96, fs: NOISE, fx: (g, s) => drag(g, s, { mode: 'mean', angle: 33, length: 20, wrap: true }) });
    for (let ch = 0; ch < 3; ch++) {
      let a = 0, b = 0; for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) { a += texel(r.src, x, y)[ch]; b += texel(r.out, x, y)[ch]; }
      assert(Math.abs(a - b) / a < 2e-3, `channel ${ch}: mean ${(a / 9216).toFixed(4)} → ${(b / 9216).toFixed(4)}`);
    }
    // smoothing: neighbours along the drag agree far more than in the noise
    let ds = 0, dout = 0; for (let y = 1; y < 95; y++) for (let x = 1; x < 95; x++) { ds += Math.abs(texel(r.src, x, y)[0] - texel(r.src, x + 1, y - 1)[0]); dout += Math.abs(texel(r.out, x, y)[0] - texel(r.out, x + 1, y - 1)[0]); }
    assert(dout < ds * 0.3, `the mean smooths along the drag (${(dout / ds).toFixed(3)} of the source's variation)`);
    // a downward drag over a frame whose top rows are black: without wrap the top rows stay black, with wrap the bottom feeds them
    const top = FS('return vec4f(select(vec3f(0.0), vec3f(0.5) + 0.5 * vec3f(hash12(floor(i.pos.xy))), y >= 16.0), 1.0);');
    for (const mode of ['mean', 'random']) {
      const dry = (await run(e, { w: 64, h: 64, fs: top, fx: (g, s) => drag(g, s, { mode, angle: -90, length: 6 }) })).out;
      const fed = (await run(e, { w: 64, h: 64, fs: top, fx: (g, s) => drag(g, s, { mode, angle: -90, length: 6, wrap: true }) })).out;
      let a = 0, b = 0; for (let y = 0; y < 3; y++) for (let x = 0; x < 64; x++) { a = Math.max(a, texel(dry, x, y)[0]); b += texel(fed, x, y)[0] / 192; }
      assert(a === 0, `${mode}, no wrap: the top rows have nothing upstream and stay black (${a})`);
      assert(b > 0.3, `${mode}, wrap: the bottom rows feed the top (${b.toFixed(3)})`);
    }
  },

  async 'finish: drag strands repeat one pickup along each segment, segments average the asked length'() {
    const e = await engine(128, 32);
    const { drag } = await looks();
    const L = 12;
    const r = await run(e, { w: 128, h: 32, fs: NOISE, fx: (g, s) => drag(g, s, { mode: 'strands', angle: 0, length: L, width: 1 }) });
    const pal = new Set(); for (let y = 0; y < 32; y++) for (let x = 0; x < 128; x++) pal.add(key(texel(r.src, x, y)));
    let runs = 0, cuts = 0;
    for (let y = 0; y < 32; y++) {
      runs++;
      for (let x = 0; x < 128; x++) { const k = key(texel(r.out, x, y)); assert(pal.has(k), `strand pixel ${x},${y} is not a source colour`); if (x && k !== key(texel(r.out, x - 1, y))) { runs++; cuts++; } }
    }
    const mean = (128 * 32) / runs;
    assert(mean > 0.7 * L && mean < 1.35 * L, `segments run ${mean.toFixed(2)} px on average, asked ${L}`);
    // neighbouring rows are separate strands: their cuts fall in different places
    let same = 0; for (let x = 1; x < 128; x++) { const a = key(texel(r.out, x, 10)) !== key(texel(r.out, x - 1, 10)), b = key(texel(r.out, x, 11)) !== key(texel(r.out, x - 1, 11)); if (a && b) same++; }
    assert(same < cuts / 32 * 0.5, `rows cut independently (${same} shared cuts)`);
  },

  async 'finish: drag along a flow layer follows the field round a curve'() {
    const e = await engine(128, 128);
    const { drag } = await looks();
    const dot = FS('return vec4f(vec3f(select(0.0, 1.0, abs(x - 104.5) < 2.0 && abs(y - 64.5) < 2.0)), 1.0);');
    const swirl = FS('return vec4f(-(y - 64.0), x - 64.0, 0.0, 1.0);');   // a rotation about the centre
    const radii = (rb) => { let m = 0, mr = 0, mr2 = 0, ma = 0; for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const v = texel(rb, x, y)[0]; if (v <= 0) continue; const r = Math.hypot(x + 0.5 - 64, y + 0.5 - 64); m += v; mr += v * r; mr2 += v * r * r; ma += v * Math.atan2(y + 0.5 - 64, x + 0.5 - 64); } const mu = mr / m; return { mu, sd: Math.sqrt(Math.max(mr2 / m - mu * mu, 0)), ang: ma / m, m }; };
    const curved = (await run(e, { w: 128, h: 128, fs: dot, layers: { swirl }, fx: (g, s, l) => drag(g, s, { mode: 'mean', flow: l.swirl, length: 20 }) })).out;
    const c = radii(curved);
    assert(Math.abs(c.mu - 40.5) < 1.2 && c.sd < 2.2, `the mean smear keeps to the circle: radius ${c.mu.toFixed(2)} ± ${c.sd.toFixed(2)} (the dot sits at 40.5)`);
    assert(Math.abs(c.ang) > 0.25 && Math.abs(c.ang) < 0.65, `and runs ${c.ang.toFixed(3)} rad round it (20 px at radius 40.5 ≈ 0.49)`);
    const rnd = (await run(e, { w: 128, h: 128, fs: dot, layers: { swirl }, fx: (g, s, l) => drag(g, s, { mode: 'random', flow: l.swirl, length: 20 }) })).out;
    const cr = radii(rnd);
    assert(Math.abs(cr.mu - 40.5) < 1.5 && cr.sd < 2.5, `random pickups follow the circle too: ${cr.mu.toFixed(2)} ± ${cr.sd.toFixed(2)}`);
    // a straight drag of the same length leaves the circle
    const straight = (await run(e, { w: 128, h: 128, fs: dot, fx: (g, s) => drag(g, s, { mode: 'mean', angle: -90, length: 20 }) })).out;
    assert(radii(straight).mu > c.mu + 1, 'the straight drag leaves the circle (sanity)');
    // flowAs 'angle': r = 0.25 turns is "up"
    const upr = (await run(e, { w: 128, h: 128, fs: dot, layers: { a: FS('return vec4f(0.25, 0.0, 0.0, 1.0);') }, fx: (g, s, l) => drag(g, s, { mode: 'mean', flow: l.a, flowAs: 'angle', length: 10 }) })).out;
    const cu = centroid(upr);
    assert(Math.abs(cu.x - 104.5) < 0.6 && 64.5 - cu.y > 7, `flowAs angle 0.25 carries up (${(cu.x - 104.5).toFixed(2)}, ${(64.5 - cu.y).toFixed(2)})`);
  },

  async 'finish: drag leaves masked pixels untouched, bit for bit, in every mode'() {
    const e = await engine(64, 64);
    const { drag } = await looks();
    const half = FS('return vec4f(vec3f(select(1.0, 0.0, x >= 32.0)), 1.0);');
    for (const mode of ['random', 'mean', 'strands']) {
      const r = await run(e, { w: 64, h: 64, fs: NOISE, layers: { half }, fx: (g, s, l) => drag(g, s, { mode, angle: 0, length: 10, mask: l.half, jitter: 2 }) });
      let worst = 0, moved = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const a = texel(r.src, x, y), b = texel(r.out, x, y), d = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
        if (x >= 34) worst = Math.max(worst, d); else if (x < 30 && d > 0.05) moved++;
      }
      assert(worst === 0, `${mode}: the masked half is untouched (max difference ${worst})`);
      assert(moved > 64 * 30 * 0.5, `${mode}: the open half is dragged (${moved} pixels moved)`);
    }
    // maskInvert swaps the halves
    const inv = await run(e, { w: 64, h: 64, fs: NOISE, layers: { half }, fx: (g, s, l) => drag(g, s, { mode: 'random', angle: 0, length: 10, mask: l.half, maskInvert: 1 }) });
    let same = true; for (let y = 0; y < 64; y++) for (let x = 0; x < 30; x++) if (key(texel(inv.src, x, y)) !== key(texel(inv.out, x, y))) same = false;
    assert(same, 'maskInvert: the left half is now the untouched one');
  },

  async 'finish: tears are barriers: the drag does not cross them, and their line is a dark crack'() {
    const e = await engine(64, 128);
    const { drag } = await looks();
    const sky = FS('return vec4f(vec3f(select(0.05, 1.0, y < 16.0)), 1.0);');
    const tears = { at: [[32, 50]], wobble: 12, wavelength: 40, crack: 0.85, lip: 0 };
    const region = (rb) => { let s = 0; for (let y = 60; y < 100; y++) for (let x = 26; x < 38; x++) s += texel(rb, x, y)[0]; return s / (40 * 12); };
    for (const mode of ['mean', 'random']) {
      const open = (await run(e, { w: 64, h: 128, fs: sky, fx: (g, s) => drag(g, s, { mode, angle: -90, length: 200 }) })).out;
      const torn = (await run(e, { w: 64, h: 128, fs: sky, fx: (g, s) => drag(g, s, { mode, angle: -90, length: 200, tears }) })).out;
      const a = region(open), b = region(torn);
      assert(a > 0.5 && b < a * 0.5, `${mode}: below the tear the sky no longer arrives (${a.toFixed(3)} → ${b.toFixed(3)})`);
      const far = texel(torn, 4, 80)[0];
      assert(far > 0.5, `${mode}: away from the tear the drag runs on (${far.toFixed(3)})`);
      let crack = Infinity; for (let x = 29; x <= 35; x++) crack = Math.min(crack, texel(torn, x, 50)[0]);
      assert(crack <= 0.16 * Math.max(texel(open, 32, 50)[0], 0.05) + 1e-3, `${mode}: the crack darkens the line through the tear's point (${crack.toFixed(4)})`);
    }
    // a fold: on a flat grey, a straight tear (no wobble) lights the left of the drag and shades the right
    const grey = FS('return vec4f(vec3f(0.5), 1.0);');
    const fold = (await run(e, { w: 64, h: 128, fs: grey, fx: (g, s) => drag(g, s, { mode: 'mean', angle: -90, length: 20, tears: { at: [[32, 64]], wobble: 0, crack: 0, lip: 0, fold: 0.8, foldWidth: 6 } }) })).out;
    const lit = texel(fold, 29, 64)[0], shade = texel(fold, 35, 64)[0], away = texel(fold, 4, 64)[0];
    assert(lit > 0.7 && shade < 0.32 && near(away, 0.5, 2e-3), `fold: lit ${lit.toFixed(3)} | shadow ${shade.toFixed(3)} | away ${away.toFixed(3)}`);
    // a count spreads tears by the seed; the same seed, the same tears
    const t1 = (await run(e, { w: 64, h: 128, fs: NOISE, fx: (g, s) => drag(g, s, { mode: 'random', length: 30, tears: { count: 2, seed: 4 } }) })).out;
    const t2 = (await run(e, { w: 64, h: 128, fs: NOISE, fx: (g, s) => drag(g, s, { mode: 'random', length: 30, tears: { count: 2, seed: 4 } }) })).out;
    let same = true; for (let i = 0; i < t1.data.length; i++) if (t1.data[i] !== t2.data[i]) { same = false; break; }
    assert(same, 'tears by count are deterministic');
  },

  async 'finish: drag is deterministic; animate re-rolls the draw per frame, a still frame stays still'() {
    const e = await engine(64, 64);
    const { drag } = await looks();
    const go = (frame, animate, seed = 0) => run(e, { w: 64, h: 64, fs: NOISE, frame, fx: (g, s) => drag(g, s, { mode: 'random', length: 12, jitter: 2, animate, seed }) }).then((r) => r.out.data);
    const eq = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    const a0 = await go(0, 0), a0b = await go(0, 0), a1 = await go(1, 0), b1 = await go(1, 1), b0 = await go(0, 1), s1 = await go(0, 0, 5);
    assert(eq(a0, a0b), 'same frame, same pixels');
    assert(eq(a0, a1), 'animate 0: frame 1 is frame 0');
    assert(!eq(b0, b1), 'animate 1: frame 1 differs');
    assert(!eq(a0, s1), 'another seed, another draw');
    let threw = null; try { await run(e, { w: 16, h: 16, fs: NOISE, fx: (g, s) => drag(g, s, { mode: 'blur' }) }); } catch (err) { threw = err; }
    assert(threw && /unknown mode "blur" \(random, mean, strands\)/.test(threw.message), `a bad mode names the modes: ${threw?.message}`);
    threw = null; try { await run(e, { w: 16, h: 16, fs: NOISE, fx: (g, s) => drag(g, s, { flow: '@nope' }) }); } catch (err) { threw = err; }
    assert(threw && /flow must be a texture or a layer handle/.test(threw.message), `a string flow is refused with a hint: ${threw?.message}`);
  },

  async 'finish: ssao darkens creases and contacts (touching spheres, a wall on a floor), not an open floor'() {
    const W = 192, H = 144;
    const e = await engine(W, H);
    const { ssao } = await looks();
    const { sdfPass } = await import('../../lib/engine/sdf.js');
    const cam = new Camera({ fov: 45, near: 0.05 }); cam.lookAt([0, 0.6, 3.2], [0, -0.6, 0]);
    // a floor, a low wall standing on it (its top below the eye, so the sky above has no depth) and two spheres that touch
    const scene = `fn map(p: vec3f) -> vec2f {
  let ground = p.y + 1.0; let wall = sd_box(p - vec3f(0.0, -0.4, -1.75), vec3f(2.5, 0.6, 0.25));
  let s1 = sd_sphere(p - vec3f(-0.5, -0.5, 0.0), 0.5); let s2 = sd_sphere(p - vec3f(0.5, -0.5, 0.0), 0.5);
  return vec2f(min(min(ground, wall), min(s1, s2)), 1.0); }`;
    const material = 'fn material(id: f32, p: vec3f, n: vec3f) -> Material { var m: Material; m.albedo = vec3f(0.0); m.emissive = vec3f(1.0); m.roughness = 1.0; m.metallic = 0.0; return m; }';
    const render = async (fx) => {
      const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true });
      const col = g.texture('col'), z = g.depthTexture('z');
      sdfPass(g, { name: 'scene', out: col, depth: z, scene, material, lights: [], ambient: [0, 0, 0], ao: false, shadows: 'none', background: [0, 0, 0] });
      const out = fx(g, col);
      g.pin(out);
      const rb = e.readback(out, { raw: true });
      g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
      e.endFrame(g);
      await e.shaders.check();
      return rb;
    };
    const plain = await render((g, c) => c);
    const ao = await render((g, c) => ssao(g, c, { radius: 0.4 }));     // depth: this frame's 'z', found by name
    cam.update(W / H);
    const px = (p) => { const v = [p[0], p[1], p[2], 1], o = [0, 0, 0, 0]; for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[r] += cam.viewProj[k * 4 + r] * v[k]; return [Math.floor((o[0] / o[3] * 0.5 + 0.5) * W), Math.floor((0.5 - o[1] / o[3] * 0.5) * H)]; };
    const at = (rb, p, r = 1) => { const [x, y] = px(p); let s = 0, n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { s += texel(rb, x + i, y + j)[0]; n++; } return s / n; };
    const open = [-0.9, -1.0, 1.3], crease = [-0.047, -0.5, 0.211], corner = [1.7, -0.95, -1.5], foot = [-0.5, -1.0, 0.56];
    for (const p of [open, crease, corner, foot]) assert(near(at(plain, p, 0), 1, 1e-3), `the test point ${p} sees geometry (${at(plain, p, 0)})`);
    const vOpen = at(ao, open), vCrease = at(ao, crease), vCorner = at(ao, corner), vFoot = at(ao, foot);    assert(vOpen > 0.95, `an open floor keeps its colour: ${vOpen.toFixed(3)}`);
    assert(vCrease < 0.75 && vCrease < vOpen - 0.2, `the gap between the touching spheres darkens: ${vCrease.toFixed(3)}`);
    assert(vCorner < vOpen - 0.1, `the wall's foot darkens: ${vCorner.toFixed(3)}`);
    assert(vFoot < vOpen - 0.1, `the floor where a sphere sits darkens: ${vFoot.toFixed(3)}`);
    const sky = texel(ao, 2, 2);
    assert(sky[0] === 0 && sky[3] === texel(plain, 2, 2)[3], 'pixels without depth are untouched');
    // output 'ao' shows the occlusion itself; strength 0 changes nothing
    const only = await render((g, c) => ssao(g, c, { radius: 0.4, output: 'ao' }));
    assert(near(at(only, crease), vCrease, 2e-3) && near(texel(only, 2, 2)[0], 1, 1e-6), 'output ao is the occlusion (1 where there is no depth)');
    const none = await render((g, c) => ssao(g, c, { radius: 0.4, strength: 0 }));
    assert(near(at(none, crease, 0), 1, 1e-3), 'strength 0 leaves the image as it was');
  },

  async 'finish: ssao leaves a depth-less frame unchanged'() {
    const e = await engine(64, 64);
    const { ssao } = await looks();
    // nothing drew depth: the image passes through, the same handle
    const r = await run(e, { w: 64, h: 64, fs: NOISE, fx: (g, s) => ssao(g, s) });
    assert(r.same, 'with no depth in the frame ssao returns its input');
    // a depth texture cleared to the far plane (0, reversed-Z) and nothing on it: every pixel as it was
    const { screenPass } = await post();
    const cam = new Camera({ fov: 45 }); cam.lookAt([0, 0, 3], [0, 0, 0]);
    const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true });
    const src = g.texture('src'), z = g.depthTexture('z');
    screenPass(g, { name: 'src', out: src, fs: NOISE });
    g.pass('clear z', { color: [], depth: { handle: z, load: 'clear', clear: 0 } }, () => {});
    const out = ssao(g, src, { depth: z, radius: 1 });
    g.pin(out); g.pin(src);
    const ob = e.readback(out, { raw: true }), sb = e.readback(src, { raw: true });
    g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
    e.endFrame(g);
    await e.shaders.check();
    const a = await ob, b = await sb;
    for (let i = 0; i < a.data.length; i++) assert(a.data[i] === b.data[i], `pixel value ${i} changed: ${b.data[i]} → ${a.data[i]}`);
  },

  async 'finish: pixelScale reproduces each source pixel as a k × k block exactly, with no drift'() {
    const W = 50, H = 50;
    const e = await engine(W, H);
    const { pixelScale } = await looks();
    const { screenPass, blit } = await post();
    const go = async (opts) => {
      const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
      const art = g.texture('art', { width: 16, height: 16 });
      screenPass(g, { name: 'art', out: art, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { let q = floor(i.pos.xy); return vec4f(hash22(q + 0.7), hash12(q * 1.3 + 2.0), 1.0); }' });
      const out = pixelScale(g, art, opts);
      const nb = g.texture('nearest-blit', { width: W, height: H }); blit(g, art, nb, { filter: 'nearest' });
      g.pin(out); g.pin(art); g.pin(nb);
      const rb = [e.readback(out, { raw: true }), e.readback(art, { raw: true }), e.readback(nb, { raw: true })];
      g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
      e.endFrame(g);
      await e.shaders.check();
      return Promise.all(rb);
    };
    const check = (out, art, kx, ky, ox, oy, edge = 'background') => {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let a = Math.floor((x - ox) / kx), b = Math.floor((y - oy) / ky);
        const inside = a >= 0 && b >= 0 && a < 16 && b < 16;
        if (edge === 'repeat') { a = ((a % 16) + 16) % 16; b = ((b % 16) + 16) % 16; } else if (edge === 'clamp') { a = Math.min(15, Math.max(0, a)); b = Math.min(15, Math.max(0, b)); }
        const want = inside || edge !== 'background' ? texel(art, a, b) : [0, 0, 0, 0];
        assert(key(texel(out, x, y)) === key(want), `k ${kx}×${ky} offset ${ox},${oy} ${edge}: pixel ${x},${y} is ${key(texel(out, x, y))}, want ${key(want)}`);
      }
    };
    const [o3, art, nb] = await go({ scale: 3, offset: [1, 2] });
    check(o3, art, 3, 3, 1, 2);
    // a nearest blit through uv stretches 16 px over 50 (3.125 per pixel): its blocks drift between 3 and 4 wide
    let widths = new Set(), run0 = 1; for (let x = 1; x < W; x++) { if (key(texel(nb, x, 0)) === key(texel(nb, x - 1, 0))) run0++; else { widths.add(run0); run0 = 1; } }
    assert(widths.size > 1, `the uv blit drifts (block widths ${[...widths]}), pixelScale does not`);
    check((await go({ scale: [2, 3], offset: [0, 0] }))[0], art, 2, 3, 0, 0);
    check((await go({ scale: 3, offset: [-4, 5], edge: 'repeat' }))[0], art, 3, 3, -4, 5, 'repeat');
    check((await go({ scale: 4, offset: [3, 3], edge: 'clamp' }))[0], art, 4, 4, 3, 3, 'clamp');
    // a crop picks the art out of a bigger source, the background shows round it
    const [oc] = await go({ scale: 5, offset: [10, 10], crop: [4, 4, 4, 4], background: [0.25, 0.5, 0.75] });
    assert(key(texel(oc, 0, 0)) === key([0.25, 0.5, 0.75, 1]), `a three-number background is opaque: ${key(texel(oc, 0, 0))}`);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) assert(key(texel(oc, x, y)) === key(texel(art, 4 + Math.floor((x - 10) / 5), 4 + Math.floor((y - 10) / 5))), `crop pixel ${x},${y}`);
  },
};
