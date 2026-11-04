// type & chrome: per-glyph layout, the glyph layer, jump-flooded distance fields, extruded letters, environment
// reflections, glint and the Amiga palette; grown, layer-masked, deformed and striped letters, env stops, the warp
// pass and distance glyph layers. Names start with "type:" or "chrome:" (--filter type / chrome).
import { engine, assert, near, texel } from './harness.js';
import { Texture, TextureUsage as T, Camera, primitives, Mesh, screenPass } from '../../lib/engine/index.js';
import { sdfPass } from '../../lib/engine/sdf.js';
import { litPipeline, envStops } from '../../lib/engine/shading.js';
import { layoutText, fontMeasure, fontAvailable, DISPLAY_FONTS, glyphLayer, GLYPH_FAR } from '../../lib/engine/text.js';
import { textSDF, jumpFloodSDF, jumpFlood, text3d, glint, amiga, readChannel, maskSDF } from '../../lib/engine/textsdf.js';
import { strokes } from '../../lib/engine/strokes.js';
import { warp } from '../../lib/engine/warp.js';

const persistent = (e, label, format, w, h) => new Texture(e, { label, width: w, height: h, format, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC });
// read a persistent texture in a frame of its own (raw floats, 4 per texel)
async function readTex(e, tex) {
  const g = e.beginFrame({ frame: 99, time: 0 }, null, { offscreen: true });
  const rb = e.readback(tex, { raw: true });
  g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
  e.endFrame(g);
  return rb;
}
const linearToSrgb = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
const SPHERE = 'fn map(p: vec3f) -> vec2f { return vec2f(sd_sphere(p, 1.0), 1.0); }';
const mirror = (rough) => `fn material(id: f32, p: vec3f, n: vec3f) -> Material { var m: Material; m.albedo = vec3f(1.0); m.emissive = vec3f(0.0); m.roughness = ${rough.toFixed(3)}; m.metallic = 1.0; return m; }`;
// a studio that is white above the horizon and black below, with a hard line between
const HORIZON_ENV = { preset: 'black', zenith: [1, 1, 1], sky: [1, 1, 1], ground: [0, 0, 0], nadir: [0, 0, 0], sharp: 1, horizon: 0 };

// the first row (from the top) of column x at which value crosses below `level`, sub-pixel by linear interpolation
function crossing(col, level = 0.5) {
  for (let y = 1; y < col.length; y++) if (col[y - 1] >= level && col[y] < level) return y - 1 + (col[y - 1] - level) / (col[y - 1] - col[y]);
  return -1;
}
// rows over which a falling column goes from hi to lo
function transitionWidth(col, hi = 0.9, lo = 0.1) { const a = crossing(col, hi), b = crossing(col, lo); return a < 0 || b < 0 ? -1 : b - a; }
// where geometry puts the horizon's reflection on a unit mirror sphere in column x: the first row whose reflected ray points down
// (level: the row where the reflected ray's y falls through that value instead of 0, the sine of an elevation)
function expectedHorizonRow(cam, x, W, H, level = 0) {
  cam.update(W / H);
  let prev = null;
  for (let y = 0; y < H; y++) {
    const { origin: o, dir: d } = cam.ray(x + 0.5, y + 0.5, W, H);
    const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1, disc = b * b - c;
    if (disc < 0) { prev = null; continue; }
    const t = -b - Math.sqrt(disc), p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const dn = d[0] * p[0] + d[1] * p[1] + d[2] * p[2], ry = d[1] - 2 * dn * p[1] - level;
    if (prev != null && prev > 0 && ry <= 0) return y - 1 + prev / (prev - ry);
    prev = ry;
  }
  return -1;
}
// a flat, unlit, white text3d (silhouette tests): the options every shape test shares
const FLAT = { bevel: 0, bevelShape: 'flat', env: null, reflections: 0, lights: [], ambient: [1, 1, 1], material: { albedo: [1, 1, 1], metallic: 0, roughness: 1 }, ao: false, shadows: 'none' };
// render text3d once under an orthographic camera (half: world half-height) → the float readback; opts go to render()
// (fov: a perspective camera instead, `eye` far away for a near-orthographic view)
async function orthoShot(e, logo, { W, H, half, eye = [0, 0, 5], time = 0, before = null, opts = {}, fov = null }) {
  const cam = fov ? new Camera({ fov, near: 0.05 }) : new Camera({ ortho: half, near: 0.05 });
  if (!fov) cam.far = 50;
  cam.lookAt(eye, [0, 0, 0]);
  const col = persistent(e, 'col', 'rgba16float', W, H);
  const g = e.beginFrame({ frame: 0, time }, cam, { offscreen: true, width: W, height: H });
  const extra = before ? before(g) : {};
  logo.render(g, { target: g.import('col', col), ...opts, ...extra });
  e.endFrame(g); await e.shaders.check();
  const rb = await readTex(e, col); col.destroy();
  return rb;
}
const hitMap = (rb) => { const W = rb.width, H = rb.height, m = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) m[i] = rb.data[i * 4 + 3] > 0.5 ? 1 : 0; return m; };
const iou = (a, b) => { let both = 0, either = 0; for (let i = 0; i < a.length; i++) { if (a[i] && b[i]) both++; if (a[i] || b[i]) either++; } return either ? both / either : 1; };
const area = (m) => m.reduce((s, v) => s + v, 0);
// the run of hits on row y: [first, last + 1] in px (−1s when the row is empty)
function rowSpan(m, W, y) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (m[y * W + x]) { if (a < 0) a = x; b = x + 1; } return [a, b]; }

export const tests = {
  async 'type: kerning makes "AV" narrower than "A" + "V"; lines wrap at maxWidth; alignment offsets are exact'() {
    const font = '400 64px Arial', fm = fontMeasure(font);
    const a = fm.measure('A').width, v = fm.measure('V').width;
    const av = layoutText({ text: 'AV', font }), flat = layoutText({ text: 'AV', font, kerning: false });
    assert(av.width < a + v - 1, `kerned "AV" ${av.width.toFixed(2)} px should be narrower than A + V = ${(a + v).toFixed(2)} px`);
    assert(near(flat.width, a + v, 0.01), `kerning off: "AV" ${flat.width.toFixed(2)} should equal A + V ${(a + v).toFixed(2)}`);
    assert(near(av.glyphs[1].x, fm.measure('AV').width - v, 0.01), `V's pen sits at the kerned advance of A: ${av.glyphs[1].x.toFixed(2)}`);
    const spaced = layoutText({ text: 'AV', font, letterSpacing: 10 });
    assert(near(spaced.width, av.width + 10, 0.01), `letterSpacing adds between glyphs, not after the last: ${spaced.width.toFixed(2)} vs ${(av.width + 10).toFixed(2)}`);
    // wrapping
    const text = 'the quick brown fox jumps over the lazy dog again and again';
    const L = layoutText({ text, font: '400 32px Arial', maxWidth: 300 });
    assert(L.lines.length >= 3, `expected at least 3 lines at 300 px, got ${L.lines.length}`);
    for (const l of L.lines) {
      assert(l.width <= 300 + 1e-6, `line "${l.text}" is ${l.width.toFixed(2)} px wide (max 300)`);
      assert(!/^\s|\s$/.test(l.text), `line "${l.text}" starts or ends with a space`);
    }
    assert(L.glyphs.filter((g) => !g.space).map((g) => g.ch).join('') === text.replace(/\s/g, ''), 'every letter appears once, in order');
    L.lines.forEach((l, i) => assert(near(l.y, L.metrics.ascent + i * L.metrics.lineHeight, 1e-6), `baseline of line ${i}`));
    // a word longer than the line breaks between letters
    const long = layoutText({ text: 'supercalifragilistic', font: '400 32px Arial', maxWidth: 120 });
    assert(long.lines.length >= 2 && long.lines.every((l) => l.width <= 120 + 1e-6), `an overlong word breaks: ${long.lines.map((l) => l.width.toFixed(0)).join(', ')}`);
    // alignment within maxWidth
    for (const align of ['left', 'center', 'right']) {
      const A = layoutText({ text: 'one two three four five six seven', font: '400 32px Arial', maxWidth: 260, align });
      for (const l of A.lines) {
        const want = align === 'left' ? 0 : align === 'center' ? (260 - l.width) / 2 : 260 - l.width;
        assert(near(l.x, want, 1e-6) && near(A.glyphs[l.start].x, want, 1e-6), `${align}: line "${l.text}" starts at ${l.x.toFixed(3)}, want ${want.toFixed(3)}`);
      }
    }
    const J = layoutText({ text: 'one two three four five six seven', font: '400 32px Arial', maxWidth: 260, align: 'justify' });
    J.lines.slice(0, -1).forEach((l) => { const g = J.glyphs[l.end - 1]; assert(near(g.x + g.width, 260, 0.01), `justified line "${l.text}" ends at ${(g.x + g.width).toFixed(2)}`); });
  },

  async 'type: display fonts on this machine (reported) and Bahnschrift condensed through the font shorthand'() {
    const have = DISPLAY_FONTS.filter((f) => fontAvailable(f, 400) || fontAvailable(f, 900));
    const normal = layoutText({ text: 'CONDENSED', font: '700 64px Bahnschrift' }).width, cond = layoutText({ text: 'CONDENSED', font: 'condensed 700 64px Bahnschrift' }).width;
    console.warn(`[type] display fonts: ${have.join(', ')} | Bahnschrift 700 "CONDENSED": normal ${normal.toFixed(1)} px, condensed ${cond.toFixed(1)} px`);
    assert(have.includes('Impact') && have.includes('Arial Black'), `Impact and Arial Black should be installed, found ${have.join(', ')}`);
  },

  async 'type: textSDF reads ≈ 0 on a glyph edge, negative inside, 10 ± 1 px at a pixel 10 px outside'() {
    const e = await engine(16, 16);
    const t = textSDF(e, { text: 'I', font: '700 120px Arial', spread: 24 });
    await e.shaders.check();
    const sdf = await t.read();
    const y = Math.round((t.ink[1] + t.ink[3]) / 2);
    const row = t.canvas.getContext('2d').getImageData(0, y, t.width, 1).data;
    let x1 = -1; for (let x = 0; x < t.width; x++) if (row[x * 4 + 3] >= 128) { x1 = x; break; }
    let x2 = -1; for (let x = x1; x < t.width; x++) if (row[x * 4 + 3] < 128) { x2 = x; break; }
    assert(x1 > 12 && x2 > x1 + 8, `found the stem from ${x1} to ${x2}`);
    const d0 = sdf.at(x1 - 1, y), d1 = sdf.at(x1, y);
    assert(d0 > 0 && d0 <= 1 && d1 <= 0 && d1 > -1, `either side of the edge: ${d0.toFixed(3)} (outside) and ${d1.toFixed(3)} (inside)`);
    const edge = x1 - 1 + d0 / (d0 - d1);                    // where the field crosses zero
    const xo = Math.round(edge - 10), want = edge - xo, got = sdf.at(xo, y);
    assert(Math.abs(got - want) <= 0.35 && Math.abs(got - 10) <= 1, `10 px outside the edge the field reads ${got.toFixed(3)} (geometry ${want.toFixed(3)})`);
    const mid = Math.round((x1 + x2 - 1) / 2), half = (x2 - x1) / 2;
    assert(sdf.at(mid, y) < 0 && Math.abs(-sdf.at(mid, y) - half) <= 1, `the middle of the stem reads ${sdf.at(mid, y).toFixed(2)}, about −${half.toFixed(1)}`);
    assert(near(sdf.at(0, 0), 24, 1e-3), `far outside the field is clamped at the spread: ${sdf.at(0, 0)}`);
    t.destroy();
  },

  async 'type: jump flooding matches a brute-force distance field of a small mask within 1 px (setup and per-frame)'() {
    const e = await engine(64, 64);
    const W = 64, H = 48, spread = 16;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(6, 5, 12, 22); x.beginPath(); x.arc(42, 24, 11, 0, Math.PI * 2); x.fill(); x.fillRect(20, 36, 30, 3);
    const img = x.getImageData(0, 0, W, H);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] >= 128 ? 255 : 0;   // binary: the reference needs no coverage model
    x.putImageData(img, 0, 0);
    const ink = (px, py) => img.data[(py * W + px) * 4 + 3] > 0;
    const bf = new Float32Array(W * H);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const inside = ink(px, py); let best = Infinity;
      for (let qy = 0; qy < H; qy++) for (let qx = 0; qx < W; qx++) if (ink(qx, qy) !== inside) best = Math.min(best, Math.hypot(qx - px, qy - py));
      const d = best === Infinity ? spread : best - 0.5;
      bf[py * W + px] = Math.max(-spread, Math.min(spread, inside ? -d : d));
    }
    const sdf = jumpFloodSDF(e, c, { spread, channel: 'alpha' });
    await e.shaders.check();
    const got = await sdf.read();
    let worst = 0, exact = 0;
    for (let i = 0; i < W * H; i++) { const d = Math.abs(got.data[i] - bf[i]); worst = Math.max(worst, d); if (d < 0.02) exact++; }
    assert(worst <= 1, `largest difference to brute force ${worst.toFixed(3)} px`);
    assert(exact >= W * H * 0.98, `${exact} of ${W * H} pixels within 0.02 px of brute force`);
    // the per-frame version through the graph gives the same field
    const mask = new Texture(e, { label: 'mask', width: W, height: H, format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT });
    mask.upload(c);
    const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
    const h = jumpFlood(g, g.import('mask', mask), { spread });
    g.pin(h);
    const rb = e.readback(h, { raw: true });
    g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
    e.endFrame(g);
    await e.shaders.check();
    const fr = await rb;
    let diff = 0; for (let i = 0; i < W * H; i++) diff = Math.max(diff, Math.abs(fr.data[i * 4] - got.data[i]));
    assert(diff < 1e-6, `per-frame and setup fields differ by ${diff}`);
    sdf.destroy(); mask.destroy();
  },

  async 'chrome: an environment with no light reproduces the plain shading (sdfPass and litPipeline)'() {
    const e = await engine(64, 64);
    const cam = new Camera({ fov: 45, near: 0.05 }); cam.lookAt([0, 0, 3], [0, 0, 0]);
    const mat = 'fn material(id: f32, p: vec3f, n: vec3f) -> Material { var m: Material; m.albedo = vec3f(0.8, 0.5, 0.3); m.emissive = vec3f(0.01); m.roughness = 0.35; m.metallic = 0.4; return m; }';
    const sd = async (env) => {
      const col = persistent(e, 'col', 'rgba16float', 64, 64);
      const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true });
      sdfPass(g, { out: g.import('col', col), scene: SPHERE, material: mat, lights: [{ pos: [3, 2, 4], intensity: 30 }], ambient: [0.02, 0.02, 0.02], env });
      e.endFrame(g); await e.shaders.check();
      const rb = await readTex(e, col); col.destroy(); return rb.data;
    };
    const a = await sd(null), b = await sd({ preset: 'black' });
    let worst = 0, lit = 0; for (let i = 0; i < a.length; i++) { worst = Math.max(worst, Math.abs(a[i] - b[i])); if (i % 4 === 0 && a[i] > 0.05) lit++; }
    assert(lit > 300, `the sphere should be lit (${lit} bright texels)`);
    assert(worst < 1e-4, `sdfPass: env black vs no env differ by ${worst}`);
    const mesh = new Mesh(e, { label: 'sphere', ...primitives.sphere(1, 64, 32) });
    const lt = async (env) => {
      const lit2 = litPipeline(e, { material: { albedo: [0.8, 0.5, 0.3], roughness: 0.35, metallic: 0.4 }, lights: [{ pos: [3, 2, 4], kind: 0, color: [1, 1, 1], intensity: 30 }], env });
      const out = persistent(e, 'lit', 'rgba16float', 64, 64);
      const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true });
      const hnd = g.import('out', out);
      g.pass('scene', { color: [{ handle: hnd, clear: { r: 0, g: 0, b: 0, a: 1 } }], depth: { handle: g.depthTexture('z') } }, (pass) => lit2.draw(pass, mesh));
      e.endFrame(g); await e.shaders.check();
      const rb = await readTex(e, out); out.destroy(); return rb.data;
    };
    const c = await lt(null), d = await lt({ preset: 'black' });
    worst = 0; for (let i = 0; i < c.length; i++) worst = Math.max(worst, Math.abs(c[i] - d[i]));
    assert(worst < 1e-4, `litPipeline: env black vs no env differ by ${worst}`);
  },

  async 'chrome: a mirror sphere reflects the horizon where geometry says it should, and roughness blurs it'() {
    const e = await engine(96, 96);
    const W = 96, H = 96, x = 48;
    const cam = new Camera({ fov: 40, near: 0.05 }); cam.lookAt([0, 0.9, 3.2], [0, 0, 0]);
    const column = async (rough, env = HORIZON_ENV) => {
      const col = persistent(e, 'col', 'rgba16float', W, H);
      const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true, width: W, height: H });
      sdfPass(g, { out: g.import('col', col), scene: SPHERE, material: mirror(rough), lights: [], ambient: [0, 0, 0], ao: false, shadows: 'none', env, steps: 96 });
      e.endFrame(g); await e.shaders.check();
      const rb = await readTex(e, col); col.destroy();
      return Array.from({ length: H }, (_, y) => texel(rb, x, y)[1]);
    };
    const want = expectedHorizonRow(cam, x, W, H);
    const sharp = await column(0.0);
    const got = crossing(sharp, 0.5 * Math.max(...sharp));
    assert(want > 10 && want < 86, `geometry puts the horizon at row ${want.toFixed(2)}`);
    assert(Math.abs(got - want) <= 1, `the horizon's reflection sits at row ${got.toFixed(2)}, geometry says ${want.toFixed(2)}`);
    const w0 = transitionWidth(sharp.map((v) => v / Math.max(...sharp)));
    const rough = await column(0.45);
    const w1 = transitionWidth(rough.map((v) => v / Math.max(...rough)));
    assert(w0 >= 0 && w0 <= 2, `a mirror shows a hard horizon: ${w0.toFixed(2)} rows from 90% to 10%`);
    assert(w1 > w0 + 3 && w1 > 3 * Math.max(w0, 1), `roughness 0.45 blurs it: ${w1.toFixed(2)} rows (mirror ${w0.toFixed(2)})`);
    // rotating the environment does not move a horizon; raising it does, in the right direction (up the sphere)
    const raised = await column(0.0, { ...HORIZON_ENV, horizon: 0.25 });
    assert(crossing(raised, 0.5 * Math.max(...raised)) < got - 2, 'a higher horizon reflects higher on the sphere');
    // the same sphere as a mesh through litPipeline
    const mesh = new Mesh(e, { label: 'sphere', ...primitives.sphere(1, 192, 96) });
    const lit = litPipeline(e, { material: { albedo: [1, 1, 1], roughness: 0.045, metallic: 1 }, lights: [], env: HORIZON_ENV, cull: 'back' });
    const out = persistent(e, 'lit', 'rgba16float', W, H);
    const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true, width: W, height: H });
    g.pass('scene', { color: [{ handle: g.import('out', out), clear: { r: 0, g: 0, b: 0, a: 1 } }], depth: { handle: g.depthTexture('z') } }, (pass) => lit.draw(pass, mesh));
    e.endFrame(g); await e.shaders.check();
    const rb = await readTex(e, out); out.destroy();
    const mc = Array.from({ length: H }, (_, y) => texel(rb, x, y)[1]);
    const mg = crossing(mc, 0.5 * Math.max(...mc));
    assert(Math.abs(mg - want) <= 1.5, `litPipeline: the horizon at row ${mg.toFixed(2)}, geometry ${want.toFixed(2)}`);
  },

  async 'chrome: an extruded letter has the mask\'s silhouette from the front and the asked depth from the side'() {
    const e = await engine(16, 16);
    const W = 128, H = 128, half = 0.8, px = 2 * half / H;
    const logo = text3d(e, { text: 'H', font: '700 160px Arial', size: 1, depth: 0.5, bevel: 0, bevelShape: 'flat', env: null, reflections: 0,
      lights: [], ambient: [1, 1, 1], material: { albedo: [1, 1, 1], metallic: 0, roughness: 1 }, ao: false, shadows: 'none' });
    const shot = async (eye) => {
      const cam = new Camera({ ortho: half, near: 0.05 }); cam.far = 50; cam.lookAt(eye, [0, 0, 0]);
      const col = persistent(e, 'col', 'rgba16float', W, H);
      const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true, width: W, height: H });
      logo.render(g, { target: g.import('col', col) });
      e.endFrame(g); await e.shaders.check();
      const rb = await readTex(e, col); col.destroy();
      return (x, y) => texel(rb, x, y)[3] > 0.5;
    };
    // front: compare with the 2D mask sampled at the same world points
    const hit = await shot([0, 0, 5]);
    const s = logo.sdf, ctx = s.canvas.getContext('2d'), m = ctx.getImageData(0, 0, s.width, s.height).data, wpp = 1 / 160;
    const cx = (s.ink[0] + s.ink[2]) / 2, cy = (s.ink[1] + s.ink[3]) / 2;
    let both = 0, either = 0, area = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const wx = ((x + 0.5) / W * 2 - 1) * half, wy = (1 - (y + 0.5) / H * 2) * half;
      const tx = Math.floor(cx + wx / wpp), ty = Math.floor(cy - wy / wpp);
      const inMask = tx >= 0 && ty >= 0 && tx < s.width && ty < s.height && m[(ty * s.width + tx) * 4 + 3] >= 128;
      const h = hit(x, y);
      if (inMask && h) both++; if (inMask || h) either++; if (inMask) area++;
    }
    assert(area > 1500, `the letter covers ${area} pixels`);
    assert(both / either >= 0.96, `front silhouette IoU with the mask ${(both / either).toFixed(4)}`);
    // side: the letter is a slab exactly `depth` thick
    const side = await shot([5, 0, 0]);
    let wmax = 0;
    for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) if (side(x, y)) n++; wmax = Math.max(wmax, n); }
    assert(Math.abs(wmax * px - 0.5) <= 1.5 * px, `seen from the side the letter is ${(wmax * px).toFixed(4)} thick (asked 0.5, pixel ${px.toFixed(4)})`);
    logo.destroy();
  },

  async 'chrome: glint streaks appear only around pixels above the threshold'() {
    const e = await engine(64, 64);
    const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
    const hdr = g.texture('hdr');
    g.pass('scene', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => {
      const p = e.shaders.fullscreen({ label: 'spots', targets: ['rgba16float'], layouts: [], fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let q = floor(i.pos.xy);
  let bright = all(q >= vec2f(16.0)) && all(q <= vec2f(17.0));
  let dim = all(q >= vec2f(44.0)) && all(q <= vec2f(45.0));
  return vec4f(vec3f(select(select(0.0, 0.8, dim), 20.0, bright)), 1.0); }` });
      pass.setPipeline(p); pass.draw(3);
    });
    const out = glint(g, hdr, { threshold: 1, points: 4, angle: 0, length: 24, strength: 1, scale: 0.5 });
    g.pin(out); g.pin(hdr);
    const ro = e.readback(out, { raw: true }), rs = e.readback(hdr, { raw: true });
    g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
    e.endFrame(g);
    await e.shaders.check();
    const o = await ro, s = await rs;
    const add = (x, y) => texel(o, x, y)[0] - texel(s, x, y)[0];
    for (const [x, y, what] of [[25, 16, 'right'], [8, 17, 'left'], [16, 26, 'down'], [17, 8, 'up']]) assert(add(x, y) > 0.05, `a streak ${what} of the bright spot: +${add(x, y).toFixed(4)} at (${x}, ${y})`);
    assert(Math.abs(add(26, 26)) < 1e-3, `a four-point star at 0° leaves the diagonal dark: ${add(26, 26)}`);
    let near44 = 0; for (let y = 36; y < 54; y++) for (let x = 36; x < 54; x++) if (!(x >= 44 && x <= 45 && y >= 44 && y <= 45)) near44 = Math.max(near44, Math.abs(add(x, y)));
    assert(near44 < 1e-3, `nothing streaks from the spot below the threshold (largest change ${near44})`);
    assert(near(texel(o, 44, 44)[0], 0.8, 1e-3), 'the dim spot itself passes through unchanged');
  },

  async 'chrome: amiga snaps every pixel to 4-bit display levels, or to the given palette'() {
    const e = await engine(64, 32);
    const run = async (opts) => {
      const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
      const hdr = g.texture('hdr');
      g.pass('scene', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => {
        const p = e.shaders.fullscreen({ label: 'ramp', targets: ['rgba16float'], layouts: [], fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(i.uv.x, i.uv.y, 1.0 - i.uv.x, 1.0); }` });
        pass.setPipeline(p); pass.draw(3);
      });
      const out = amiga(g, hdr, opts); g.pin(out);
      const rb = e.readback(out, { raw: true });
      g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
      e.endFrame(g); await e.shaders.check();
      return rb;
    };
    const q = await run({ bits: 4, dither: 'bayer4' });
    let off = 0; for (let i = 0; i < q.data.length; i++) { if (i % 4 === 3) continue; const v = linearToSrgb(q.data[i]) * 15; off = Math.max(off, Math.abs(v - Math.round(v))); }
    assert(off < 0.02, `every channel lands on a 4-bit level (largest miss ${off.toFixed(4)} of a level)`);
    const pal = await run({ colors: ['#000000', '#ffffff', '#ff0000', '#0040ff'], dither: 'none' });
    const lin = ['#000000', '#ffffff', '#ff0000', '#0040ff'].map((h) => [1, 3, 5].map((k) => { const c = parseInt(h.slice(k, k + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }));
    let bad = 0; for (let i = 0; i < pal.data.length; i += 4) if (!lin.some((c) => Math.abs(c[0] - pal.data[i]) + Math.abs(c[1] - pal.data[i + 1]) + Math.abs(c[2] - pal.data[i + 2]) < 3e-3)) bad++;
    assert(bad === 0, `${bad} pixels are not one of the four palette colours`);
  },

  async 'type: the glyph layer draws each glyph where the layout puts it; per-glyph rotation and opacity'() {
    const e = await engine(16, 16);
    const W = 256, H = 128;
    const layer = glyphLayer(e, { text: 'HI', font: '700 64px Arial', position: [128, 64], color: [1, 1, 1] });
    const draw = async () => {
      const out = persistent(e, 'glyphs', 'rgba16float', W, H);
      const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
      layer.render(g, { target: g.import('out', out), clear: { r: 0, g: 0, b: 0, a: 0 } });
      e.endFrame(g); await e.shaders.check();
      const rb = await readTex(e, out); out.destroy(); return rb;
    };
    const ink = (rb) => {   // ink centroid, bounds and total over the whole target
      let sx = 0, sy = 0, sw = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const a = texel(rb, x, y)[3]; if (a > 0.5) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } sx += a * (x + 0.5); sy += a * (y + 0.5); sw += a;
      }
      return { cx: sx / Math.max(sw, 1e-9), cy: sy / Math.max(sw, 1e-9), w: x1 - x0 + 1, h: y1 - y0 + 1, total: sw };
    };
    const both = ink(await draw());
    const rects = layer.rects();
    assert(rects.length === 2 && rects[0].ch === 'H' && rects[1].ch === 'I', `two ink glyphs, got ${rects.map((r) => r.ch).join('')}`);
    // each glyph alone (the other at opacity 0): its ink sits where the layout says (H and I are symmetric: centroid = box centre)
    layer.glyph(1, { opacity: 0 }); const onlyH = ink(await draw());
    layer.glyph(1, { opacity: 1 }); layer.glyph(0, { opacity: 0 }); const onlyI = ink(await draw());
    const L = layer.layout, ax = 128 - L.width / 2, ay = 64 - L.height / 2;
    [onlyH, onlyI].forEach((b, k) => {
      const g = layer.inkGlyphs[k], want = [ax + (g.bbox[0] + g.bbox[2]) / 2, ay + (g.bbox[1] + g.bbox[3]) / 2];
      assert(Math.hypot(b.cx - want[0], b.cy - want[1]) < 1.5, `"${g.ch}" ink centred at (${b.cx.toFixed(1)}, ${b.cy.toFixed(1)}), layout says (${want[0].toFixed(1)}, ${want[1].toFixed(1)})`);
    });
    assert(Math.abs(onlyH.total + onlyI.total - both.total) < 0.01 * both.total, `opacity 0 removes exactly one glyph: ${onlyH.total.toFixed(1)} + ${onlyI.total.toFixed(1)} vs ${both.total.toFixed(1)}`);
    layer.glyph(1, { rotate: 90 });
    const turned = ink(await draw());
    assert(onlyI.h > onlyI.w * 2 && turned.w > turned.h * 2, `rotating the I by 90° lays it down: ${onlyI.w}×${onlyI.h} → ${turned.w}×${turned.h}`);
    assert(Math.hypot(turned.cx - onlyI.cx, turned.cy - onlyI.cy) < 1.5, 'a glyph turns about its own centre');
    layer.destroy();
  },

  async 'type: maskSDF makes a black-on-white bitmap (canvas or texture) a field that is negative inside the ink'() {
    const e = await engine(16, 16);
    const c = document.createElement('canvas'); c.width = 60; c.height = 40;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 60, 40); x.fillStyle = '#000'; x.fillRect(20, 10, 20, 20);   // a black square on paper
    const a = maskSDF(e, c, { channel: 'luma', invert: true, spread: 12 });
    const tex = new Texture(e, { label: 'logo', width: 60, height: 40, format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT });
    tex.upload(c);
    const b = maskSDF(e, tex, { channel: 'luma', invert: true, spread: 12 });
    await e.shaders.check();
    assert(a.ink.join() === [a.padding + 20, a.padding + 10, a.padding + 40, a.padding + 30].join(), `canvas route finds the ink box: ${a.ink}`);
    const fa = await a.read(), fb = await b.read();
    for (const [f, s, name] of [[fa, a, 'canvas'], [fb, b, 'texture']]) {
      const p = s.padding, centre = f.at(p + 30, p + 20), out = f.at(p + 8, p + 20), border = f.at(0, 0);
      assert(centre < -9 && centre > -11, `${name}: the square's centre is 10 px inside: ${centre.toFixed(2)}`);
      assert(Math.abs(out - 12) < 1e-3 || Math.abs(out - 12) <= 0.6, `${name}: 12 px left of the square: ${out.toFixed(2)}`);
      assert(near(border, 12, 1e-3), `${name}: the paper border reads as outside (clamped at the spread): ${border}`);
    }
    a.destroy(); b.destroy(); tex.destroy();
  },

  async 'type: a glyph layer with `box` puts its ink exactly into that rectangle, stretched'() {
    const e = await engine(16, 16);
    const W = 200, H = 120, box = [30, 20, 170, 90];
    const layer = glyphLayer(e, { text: 'HIH', font: '700 48px Arial', box, color: [1, 1, 1] });
    const out = persistent(e, 'box', 'rgba16float', W, H);
    const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
    layer.render(g, { target: g.import('out', out), clear: { r: 0, g: 0, b: 0, a: 0 } });
    e.endFrame(g); await e.shaders.check();
    const rb = await readTex(e, out);
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (texel(rb, x, y)[3] > 0.5) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
    assert([x0 - box[0], y0 - box[1], x1 - box[2], y1 - box[3]].every((d) => Math.abs(d) <= 1), `ink spans [${x0}, ${y0}, ${x1}, ${y1}], box [${box}]`);
    out.destroy(); layer.destroy();
  },

  async 'chrome: a chrome title with floor, props, two bounces, an env image and glint compiles and renders finite'() {
    const e = await engine(160, 90);
    const { envImage } = await import('../../lib/engine/shading.js');
    const pano = document.createElement('canvas'); pano.width = 64; pano.height = 32;
    const px = pano.getContext('2d'); const grad = px.createLinearGradient(0, 0, 0, 32); grad.addColorStop(0, '#2040ff'); grad.addColorStop(0.5, '#ffffff'); grad.addColorStop(0.51, '#402010'); grad.addColorStop(1, '#000'); px.fillStyle = grad; px.fillRect(0, 0, 64, 32);
    const img = envImage(e, pano);
    const cam = new Camera({ fov: 35, near: 0.05 }); cam.lookAt([0.6, 0.5, 4], [0, 0, 0]);
    for (const env of [{ preset: 'chrome90s' }, { preset: 'studio', image: img }]) {
      const logo = text3d(e, { text: 'UI', font: '900 160px "Arial Black"', depth: 0.4, bevel: 0.05, env, reflections: 2,
        floor: { y: -0.5, tile: 0.4, colors: ['#704020', '#101820'], roughness: 0.2, grain: 0.4 }, props: [{ shape: 'sphere', position: [1.4, 0.2, -0.6], radius: 0.35, material: { preset: 'gold' } }] });
      const col = persistent(e, 'col', 'rgba16float', 160, 90);
      const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true, width: 160, height: 90 });
      const hdr = g.import('col', col);
      logo.render(g, { target: hdr, depth: g.depthTexture('z') });
      const out = glint(g, hdr, { threshold: 1.5, points: 8, length: 40 }); g.pin(out);
      const rb = e.readback(out, { raw: true });
      g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
      e.endFrame(g); await e.shaders.check();
      const o = await rb;
      let finite = 0, lit = 0; for (let i = 0; i < o.data.length; i += 4) { if (Number.isFinite(o.data[i]) && Number.isFinite(o.data[i + 1]) && Number.isFinite(o.data[i + 2])) finite++; if (o.data[i] + o.data[i + 1] + o.data[i + 2] > 0.05) lit++; }
      assert(finite === 160 * 90, `${160 * 90 - finite} non-finite pixels with env ${env.preset}`);
      assert(lit > 160 * 90 * 0.2, `the letters and floor should light a fifth of the frame or more, ${lit} pixels (env ${env.preset})`);
      col.destroy(); logo.destroy();
    }
  },

  async 'chrome: grow fattens a letter by the asked px on every side (the field is rebuilt when it must reach further); negative grow thins it'() {
    const e = await engine(16, 16);
    const W = 256, H = 256, half = 1.28;   // 0.01 world per screen px, and size 1.6 / 160 px = 0.01 world per font px: 1 px = 1 px
    const logo = text3d(e, { text: 'I', font: '700 160px Arial', size: 1.6, depth: 0.3, ...FLAT });
    const measure = async () => {
      const m = hitMap(await orthoShot(e, logo, { W, H, half }));
      const [a, b] = rowSpan(m, W, H / 2);
      let top = -1, bottom = -1; for (let y = 0; y < H; y++) if (rowSpan(m, W, y)[0] >= 0) { if (top < 0) top = y; bottom = y + 1; }
      return { w: b - a, h: bottom - top };
    };
    const base = await measure(), spread0 = logo.sdf.spread;
    logo.set({ grow: 8 }); const fat = await measure();
    logo.set({ grow: -4 }); const thin = await measure();
    logo.set({ grow: 40 }); const huge = await measure(); const spread40 = logo.sdf.spread;
    assert(base.w > 15 && base.h > 100, `the I is ${base.w} × ${base.h} px`);
    assert(Math.abs(fat.w - base.w - 16) <= 1.5 && Math.abs(fat.h - base.h - 16) <= 1.5, `grow 8: ${base.w} × ${base.h} → ${fat.w} × ${fat.h} px (want +16 each way)`);
    assert(Math.abs(base.w - thin.w - 8) <= 1.5 && Math.abs(base.h - thin.h - 8) <= 1.5, `grow −4: ${base.w} × ${base.h} → ${thin.w} × ${thin.h} px (want −8)`);
    assert(Math.abs(huge.w - base.w - 80) <= 2 && Math.abs(huge.h - base.h - 80) <= 2, `grow 40: ${base.w} × ${base.h} → ${huge.w} × ${huge.h} px (want +80)`);
    assert(spread0 < 44 && spread40 >= 44, `the field reached ${spread0} px, then ${spread40} px for grow 40`);
    logo.destroy();
  },

  async 'chrome: a strokes layer as the mask: the silhouette is the stroke coverage every frame, and a longer draw-on shows more letter'() {
    const e = await engine(16, 16);
    const W = 160, H = 120;
    const pen = strokes(e, { stage: [W, H], paths: [[[28, 92], [50, 28], [80, 92], [110, 28], [132, 92]]], width: 14, cap: 'round', join: 'round', color: '#ffffff' });
    const logo = text3d(e, { mask: '@ink', size: 2, depth: 0.2, ...FLAT });   // framed whole: world height 2 = 120 px under ortho half 1
    const ink = persistent(e, 'ink', 'rgba16float', W, H);
    const frame = async (trim, viaRef) => {
      pen.set({ trim: [0, trim] });
      const rb = await orthoShot(e, logo, { W, H, half: 1, before: (g) => {
        const h = g.import('ink', ink);
        pen.render(g, { target: h, load: 'clear', clear: [0, 0, 0, 0] });
        return viaRef ? { ref: (n) => { assert(n === 'ink', `ref was asked for "${n}"`); return h; } } : { mask: h };
      } });
      const cover = await readTex(e, ink), c = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) c[i] = cover.data[i * 4 + 3] >= 0.5 ? 1 : 0;
      return { hit: hitMap(rb), cover: c };
    };
    const full = await frame(1, false), part = await frame(0.5, true);
    const j1 = iou(full.hit, full.cover), j2 = iou(part.hit, part.cover), r = area(part.hit) / area(full.hit);
    assert(area(full.cover) > 1500, `the strokes cover ${area(full.cover)} px`);
    assert(j1 >= 0.95 && j2 >= 0.95, `silhouette against stroke coverage, IoU: trim 1 ${j1.toFixed(4)}, trim 0.5 ${j2.toFixed(4)}`);
    assert(r > 0.35 && r < 0.7, `trim 0.5 shows ${r.toFixed(3)} of the whole letter`);
    assert(logo.bounds.height === 2 && Math.abs(logo.bounds.width - 2 * W / H) < 1e-9, `a layer mask is framed whole: ${JSON.stringify(logo.bounds)}`);
    let threw = null; try { await orthoShot(e, logo, { W, H, half: 1 }); } catch (err) { threw = err.message; }
    assert(threw && /is a layer/.test(threw), `a layer mask without this frame's handle says so: ${threw}`);
    ink.destroy(); logo.destroy(); pen.destroy();
  },

  async 'chrome: env stops paint a vertical ramp: hard band edges reflect where geometry puts their elevations, the sky colours are ignored'() {
    // the CPU side: sorted, ties kept in order, padded with the last stop, clear errors
    const s = envStops([[10, '#ffffff'], [-5, [0, 0, 0]]]);
    assert(s.stopN === 2 && s.st0[3] === -5 && s.st1[3] === 10 && s.st7[3] === 10 && s.st7[0] === 1, `stops sorted and padded: ${JSON.stringify(s)}`);
    for (const bad of [[], Array(9).fill([0, '#fff']), [[0, 'red']], [['up', '#fff']]]) { let ok = false; try { envStops(bad); } catch { ok = true; } assert(ok, `envStops(${JSON.stringify(bad)}) should throw`); }
    const e = await engine(96, 96);
    const W = 96, H = 96, x = 48;
    const cam = new Camera({ fov: 40, near: 0.05 }); cam.lookAt([0, 0.9, 3.2], [0, 0, 0]);
    const column = async (env) => {
      const col = persistent(e, 'col', 'rgba16float', W, H);
      const g = e.beginFrame({ frame: 0, time: 0 }, cam, { offscreen: true, width: W, height: H });
      sdfPass(g, { out: g.import('col', col), scene: SPHERE, material: mirror(0.0), lights: [], ambient: [0, 0, 0], ao: false, shadows: 'none', env, steps: 96 });
      e.endFrame(g); await e.shaders.check();
      const rb = await readTex(e, col); col.destroy();
      return Array.from({ length: H }, (_, y) => texel(rb, x, y));
    };
    const grey = [0.1, 0.1, 0.1], red = [1, 0, 0], green = [0, 1, 0], blue = [0, 0, 1];
    const c = await column({ preset: 'black', zenith: '#ff00ff', sky: '#ff00ff', ground: '#ffff00', nadir: '#ffff00', sharp: 0,
      stops: [[25, green], [-90, grey], [-20, grey], [-20, red], [0, red], [0, green], [25, blue], [90, blue]] });   // out of order on purpose
    const rows = {};
    // (near the rim a mirror sphere reflects the view ray itself, so each band also shows briefly there: look near the row)
    const fallNear = (vals, level, around) => { for (let y = Math.max(1, Math.floor(around) - 4); y <= Math.min(vals.length - 1, Math.ceil(around) + 4); y++) if (vals[y - 1] >= level && vals[y] < level) return y - 1 + (vals[y - 1] - level) / (vals[y - 1] - vals[y]); return -1; };
    for (const [deg, ch, name] of [[25, 2, 'blue'], [0, 1, 'green'], [-20, 0, 'red']]) {
      const want = expectedHorizonRow(cam, x, W, H, Math.sin(deg * Math.PI / 180)), vals = c.map((t) => t[ch]);
      const got = fallNear(vals, 0.5 * Math.max(...vals), want);
      rows[deg] = want;
      assert(want > 5 && want < 91 && Math.abs(got - want) <= 1, `the ${name} band ends at row ${got.toFixed(2)}, geometry puts ${deg}° at ${want.toFixed(2)}`);
    }
    // inside each band the stop's colour, nothing of the sky or ground colours
    const mid = (a, b) => c[Math.round((a + b) / 2)];
    const g0 = mid(rows[25], rows[0]), r0 = mid(rows[0], rows[-20]);
    assert(g0[1] > 0.9 && g0[0] < 0.02 && g0[2] < 0.02, `between 0° and 25° the mirror shows green: ${g0.map((v) => v.toFixed(3))}`);
    assert(r0[0] > 0.9 && r0[1] < 0.02 && r0[2] < 0.02, `between −20° and 0° it shows red: ${r0.map((v) => v.toFixed(3))}`);
    // a two-stop ramp is linear in elevation (rows near the middle of the sphere, where Fresnel is flat)
    const ramp = await column({ preset: 'black', stops: [[-90, [0, 0, 0]], [90, [1, 1, 1]]] });
    const elev = (y) => { cam.update(W / H); const { origin: o, dir: d } = cam.ray(x + 0.5, y + 0.5, W, H); const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], cc = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1, t = -b - Math.sqrt(b * b - cc), p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], dn = d[0] * p[0] + d[1] * p[1] + d[2] * p[2]; return Math.asin(d[1] - 2 * dn * p[1]) * 180 / Math.PI; };
    const [ya, yb] = [44, 56], ratio = ramp[ya][1] / ramp[yb][1], want = (elev(ya) + 90) / (elev(yb) + 90);
    assert(Math.abs(ratio / want - 1) < 0.03, `ramp brightness ratio ${ratio.toFixed(4)} between rows ${ya} and ${yb}, elevations say ${want.toFixed(4)}`);
  },

  async 'chrome: twist turns each slice of an extruded slab by twist·height, bend curls it back, and the shortened march never overshoots'() {
    const e = await engine(16, 16);
    const W = 256, H = 256, half = 1.2, px = 2 * half / H;
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(48, 28, 160, 200);           // 1.6 × 2.0 world at size 2
    const slab = (more) => text3d(e, { mask: c, channel: 'alpha', size: 2, depth: 0.2, ...FLAT, ...more });
    const tw = 60, logo = slab({ deform: { twist: tw, axis: 'y' } });
    const m = hitMap(await orthoShot(e, logo, { W, H, half }));
    for (const wy of [0, 0.5, -0.8]) {
      const row = Math.floor((1 - wy / half) / 2 * H), [a, b] = rowSpan(m, W, row);
      const th = tw * Math.PI / 180 * (half * (1 - (row + 0.5) / H * 2)), want = (1.6 * Math.abs(Math.cos(th)) + 0.2 * Math.abs(Math.sin(th))) / px;
      assert(Math.abs((b - a) - want) <= 2, `twist ${tw}°/unit, world y ${wy}: the slab is ${b - a} px wide, the turned slice ${want.toFixed(1)} px`);
    }
    // the default march against a fine one (quarter steps, many of them): the same silhouette, no holes
    const fine = hitMap(await orthoShot(e, slab({ deform: { twist: tw, axis: 'y' }, stepScale: 0.2, steps: 1024 }), { W, H, half }));
    assert(iou(m, fine) >= 0.995, `twisted slab: default vs fine march IoU ${iou(m, fine).toFixed(4)}`);
    // a distant, near-orthographic camera (3.2° at 43 units: the same framing) still reaches the twisted letters
    const far = hitMap(await orthoShot(e, logo, { W, H, half, fov: 2 * Math.atan(half / 43) * 180 / Math.PI, eye: [0, 0, 43] }));
    assert(iou(m, far) >= 0.97, `twisted slab seen from 43 units: IoU with the orthographic view ${iou(m, far).toFixed(4)} (${area(far)} px)`);
    // bend 45°/unit about y: seen from the side the slab's ends curl back to z ≈ −0.32 (front face at +0.1)
    const bent = slab({ deform: { bend: 45 } });
    const side = hitMap(await orthoShot(e, bent, { W, H, half, eye: [5, 0, 0] }));
    let wmax = 0; for (let y = 0; y < H; y++) { const [a, b] = rowSpan(side, W, y); if (a >= 0) wmax = Math.max(wmax, b - a); }
    const R = 1 / (45 * Math.PI / 180), phi = 0.8 / R, wantZ = 0.1 - ((R - 0.1) * Math.cos(phi) - R);
    assert(Math.abs(wmax * px - wantZ) <= 2.5 * px, `bent slab from the side: ${(wmax * px).toFixed(3)} deep, geometry ${wantZ.toFixed(3)}`);
    const bentFine = hitMap(await orthoShot(e, slab({ deform: { bend: 45 }, stepScale: 0.2, steps: 1024 }), { W, H, half, eye: [5, 0, 0] }));
    assert(iou(side, bentFine) >= 0.995, `bent slab: default vs fine march IoU ${iou(side, bentFine).toFixed(4)}`);
    // noise: a function of the clock (the same time, the same pixels; another time, another shape)
    const wob = slab({ deform: { noise: { amp: 0.06, freq: 2, speed: 1 } } });
    const n0 = hitMap(await orthoShot(e, wob, { W, H, half, time: 1 })), n1 = hitMap(await orthoShot(e, wob, { W, H, half, time: 1 })), n2 = hitMap(await orthoShot(e, wob, { W, H, half, time: 1.5 }));
    assert(iou(n0, n1) === 1, 'noise deform: the same time gives the same pixels');
    assert(iou(n0, n2) < 0.995, `noise deform: half a second later the edge has moved (IoU ${iou(n0, n2).toFixed(4)})`);
    const nf = hitMap(await orthoShot(e, slab({ deform: { noise: { amp: 0.06, freq: 2, speed: 1 } }, stepScale: 0.2, steps: 1024 }), { W, H, half, time: 1 }));
    assert(iou(n0, nf) >= 0.99, `noise deform: default vs fine march IoU ${iou(n0, nf).toFixed(4)}`);
    for (const l of [logo, bent, wob]) l.destroy();
  },

  async 'chrome: side stripes slice the walls into colour bands along the depth, front to back, with or without a deform'() {
    const e = await engine(16, 16);
    const W = 256, H = 256, half = 1.2, px = 2 * half / H;
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(48, 28, 160, 200);
    const side = { albedo: [0, 0, 0], metallic: 0, roughness: 1, stripes: 4, colors: ['#ff0000', '#00ff00'], into: 'emissive' };
    for (const deform of [null, { twist: 0, axis: 'y' }]) {
      const logo = text3d(e, { mask: c, channel: 'alpha', size: 2, depth: 0.8, ...FLAT, side, deform });
      const rb = await orthoShot(e, logo, { W, H, half, eye: [5, 0, 0] });        // from +x: screen right is −z, the front face on the left
      const y = H / 2;
      for (const [k, z] of [[0, 0.3], [1, 0.1], [2, -0.1], [3, -0.3]]) {
        const sx = Math.round(W / 2 - z / px), t = texel(rb, sx, y), want = k % 2 ? [0, 1, 0] : [1, 0, 0];
        assert(t[3] > 0.5 && Math.abs(t[0] - want[0]) < 0.02 && Math.abs(t[1] - want[1]) < 0.02, `${deform ? 'deformed' : 'plain'}: band ${k} (z ${z}) at x ${sx} is ${t.slice(0, 3).map((v) => v.toFixed(3))}, want ${want}`);
      }
      // the band edges sit at the quarter depths, to a pixel
      const edgeX = (z) => W / 2 - z / px;
      for (const z of [0.2, 0, -0.2]) {
        let flip = -1; for (let sx = Math.floor(edgeX(z)) - 4; sx <= Math.ceil(edgeX(z)) + 4; sx++) { const a = texel(rb, sx, y), b = texel(rb, sx + 1, y); if ((a[0] > a[1]) !== (b[0] > b[1])) { flip = sx + 1; break; } }
        assert(flip >= 0 && Math.abs(flip - edgeX(z)) <= 1.01, `${deform ? 'deformed' : 'plain'}: a band edge at x ${flip}, want ${edgeX(z).toFixed(2)} (z ${z})`);
      }
      logo.destroy();
    }
  },

  async 'type: warp moves a layer through a seekable field; echo copies at earlier times show behind it; the window holds its border still'() {
    const e = await engine(128, 128);
    const W = 128, H = 128;
    const run = async (params, { time = 2, bars = false } = {}) => {
      const g = e.beginFrame({ frame: 0, time }, null, { offscreen: true, width: W, height: H });
      const src = g.texture('hdr'), layer = g.texture('letters');
      screenPass(g, { name: 'ground', out: src, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(0.0, 0.0, 1.0, 1.0); }' });
      screenPass(g, { name: 'letters', out: layer, params: { bars: bars ? 1 : 0 }, fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let a = select(clamp(20.5 - length(p - vec2f(64.0)), 0.0, 1.0), select(0.0, 1.0, fract(p.x / 16.0) < 0.5), U.bars > 0.5);
  return vec4f(a, a, a, a); }` });
      const out = warp(g, src, { layer, ...params }); g.pin(out);
      const rb = e.readback(out, { raw: true });
      g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
      e.endFrame(g); await e.shaders.check();
      return rb;
    };
    const echo = { copies: 8, lag: 0.15, colors: ['#ff0000', '#00ff00'], band: 1 };
    const still = await run({ amp: 0, echo });
    let tinted = 0; for (let i = 0; i < W * H; i++) if (still.data[i * 4] > 0.3 && still.data[i * 4 + 2] < 0.7) tinted++;
    assert(near(texel(still, 64, 64)[0], 1, 1e-3) && near(texel(still, 4, 4)[2], 1, 1e-3) && tinted === 0, `amp 0: the layer over the ground and every echo hidden under it (${tinted} tinted px)`);
    const moving = { amp: 12, freq: 0.02, speed: 1, echo };
    const a = await run(moving), b = await run(moving), later = await run(moving, { time: 2.5 });
    let echoes = 0, same = 0, moved = 0;
    for (let i = 0; i < W * H; i++) {
      const r = a.data[i * 4], gg = a.data[i * 4 + 1], bl = a.data[i * 4 + 2];
      if ((r > 0.5 && gg < 0.5 && bl < 0.5) || (gg > 0.5 && r < 0.5 && bl < 0.5)) echoes++;
      if (a.data[i * 4] === b.data[i * 4] && a.data[i * 4 + 1] === b.data[i * 4 + 1] && a.data[i * 4 + 2] === b.data[i * 4 + 2]) same++;
      if (Math.abs(a.data[i * 4 + 1] - later.data[i * 4 + 1]) > 0.5) moved++;
    }
    assert(echoes > 40, `the echo shows as red and green copies behind the disc: ${echoes} px`);
    assert(same === W * H, `the same clock gives the same frame (${W * H - same} px differ)`);
    assert(moved > 20, `half a second later the warp has moved: ${moved} px changed`);
    // a window [32, 32, 96, 96] with edge 0: nothing outside it moves
    const flat = await run({ amp: 0 }, { bars: true }), win = await run({ amp: 12, freq: 0.02, speed: 1, window: [32, 32, 96, 96] }, { bars: true });
    let outside = 0, inside = 0;
    for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
      const d = Math.abs(texel(flat, xx, y)[0] - texel(win, xx, y)[0]);
      if (xx < 32 || xx >= 96 || y < 32 || y >= 96) outside = Math.max(outside, d); else if (d > 0.5) inside++;
    }
    assert(outside < 1e-3 && inside > 50, `window: largest change outside ${outside}, ${inside} px changed inside`);
    const curl = await run({ field: 'curl', amp: 12, freq: 0.02, speed: 1 }, { bars: true });
    let finite = true, swirled = 0; for (let i = 0; i < W * H; i++) { if (!Number.isFinite(curl.data[i * 4])) finite = false; if (Math.abs(curl.data[i * 4] - flat.data[i * 4]) > 0.5) swirled++; }
    assert(finite && swirled > 50, `curl field: finite ${finite}, ${swirled} px moved`);
  },

  async 'type: a distance glyph layer reads 0 where coverage reads ½, px outside, the union where glyphs overlap; a warp of it is as crisp as coverage'() {
    const e = await engine(16, 16);
    const W = 160, H = 100;
    const opts = { text: 'I', font: '700 64px Arial', position: [80, 50], color: [1, 1, 1], spread: 16 };
    const cov = glyphLayer(e, opts), dist = glyphLayer(e, { ...opts, output: 'distance' });
    const draw = async (layer) => {
      const out = persistent(e, 'glyphs', 'rgba16float', W, H);
      const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
      layer.render(g, { target: g.import('out', out), load: 'clear', clear: { r: 0, g: 0, b: 0, a: 0 } });
      e.endFrame(g); await e.shaders.check();
      const rb = await readTex(e, out); out.destroy(); return rb;
    };
    const C = await draw(cov), D = await draw(dist), y = 50;
    // the stem's left edge on the middle row: where coverage passes ½ and where the distance passes 0
    let xc = -1, xd = -1;
    for (let x = 1; x < W; x++) { const a0 = texel(C, x - 1, y)[3], a1 = texel(C, x, y)[3]; if (a0 < 0.5 && a1 >= 0.5) { xc = x - 1 + (0.5 - a0) / (a1 - a0); break; } }
    for (let x = 1; x < W; x++) { const d0 = texel(D, x - 1, y)[0], d1 = texel(D, x, y)[0]; if (d0 > 0 && d1 <= 0) { xd = x - 1 + d0 / (d0 - d1); break; } }
    assert(xc > 10 && Math.abs(xc - xd) < 0.35, `the edge: coverage ½ at x ${xc.toFixed(3)}, distance 0 at x ${xd.toFixed(3)}`);
    const xo = Math.round(xd - 10), got = texel(D, xo, y)[0];
    assert(Math.abs(got - (xd - xo)) < 0.75, `${(xd - xo).toFixed(2)} px left of the edge the layer reads ${got.toFixed(3)}`);
    assert(texel(D, Math.round(xd + 4), y)[0] < -2, 'inside the stem the distance is negative');
    assert(texel(D, 2, 2)[0] === GLYPH_FAR && texel(D, 2, 2)[3] === 1, `where no glyph reaches it reads GLYPH_FAR: ${texel(D, 2, 2)}`);
    // overlapping glyphs (negative letter spacing): the union, never a later quad's outside over earlier ink
    const pair = glyphLayer(e, { ...opts, text: 'II', letterSpacing: -22, output: 'distance' }), pairCov = glyphLayer(e, { ...opts, text: 'II', letterSpacing: -22 });
    const P = await draw(pair), PC = await draw(pairCov);
    let worst = -1e9, inked = 0; for (let x = 0; x < W; x++) if (texel(PC, x, y)[3] > 0.99) { inked++; worst = Math.max(worst, texel(P, x, y)[0]); }
    assert(inked > 8 && worst < 0, `wherever the pair inks, its field is negative (largest ${worst.toFixed(3)} over ${inked} px)`);
    // a still warp of the distance layer draws the same letter as one of the coverage layer
    const composite = async (layer, source) => {
      const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true, width: W, height: H });
      const src = g.texture('hdr'), l = g.texture('letters', { format: 'rgba16float' });
      screenPass(g, { name: 'ground', out: src, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, 1.0); }' });
      layer.render(g, { target: l, load: 'clear', clear: { r: 0, g: 0, b: 0, a: 0 } });
      const out = warp(g, src, { layer: l, source, amp: 0, color: '#ffffff' }); g.pin(out);
      const rb = e.readback(out, { raw: true });
      g.pass('noop', { color: [{ handle: g.canvas }] }, () => {});
      e.endFrame(g); await e.shaders.check();
      return rb;
    };
    const wc = await composite(cov, 'coverage'), wd = await composite(dist, 'distance');
    let sum = 0, big = 0; for (let i = 0; i < W * H; i++) { const d = Math.abs(wc.data[i * 4] - wd.data[i * 4]); sum += d; big = Math.max(big, d); }
    assert(sum / (W * H) < 0.01 && big < 0.6, `warped distance vs warped coverage: mean difference ${(sum / (W * H)).toFixed(4)}, largest ${big.toFixed(3)}`);
    cov.destroy(); dist.destroy(); pair.destroy(); pairCov.destroy();
  },

  async 'type: glyph grow moves every edge by its px (negative thins) and keeps a measured box, the grown ink filling it; the field reaches at the box fit\'s scale'() {
    const e = await engine(16, 16);
    const W = 220, H = 140;
    const draw = async (layer) => {
      const out = persistent(e, 'grow', 'rgba16float', W, H);
      const g = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
      layer.render(g, { target: g.import('out', out), load: 'clear', clear: { r: 0, g: 0, b: 0, a: 0 } });
      e.endFrame(g); await e.shaders.check();
      const rb = await readTex(e, out); out.destroy(); return rb;
    };
    const al = (rb, x, y) => texel(rb, x, y)[3];
    // sub-pixel edges where coverage passes ½ along a row or a column (pixel centres at k + 0.5; a pixel at exactly ½ is the edge)
    const edgesX = (rb, y) => { const o = []; for (let x = 1; x < W; x++) { const p = al(rb, x - 1, y), q = al(rb, x, y); if ((p < 0.5) !== (q < 0.5)) o.push(x - 0.5 + (0.5 - p) / (q - p)); } return o; };
    const edgesY = (rb, x) => { const o = []; for (let y = 1; y < H; y++) { const p = al(rb, x, y - 1), q = al(rb, x, y); if ((p < 0.5) !== (q < 0.5)) o.push(y - 0.5 + (0.5 - p) / (q - p)); } return o; };
    const f2 = (v) => v.map((x) => x.toFixed(2)).join(', ');
    // no box: an I's four edges move out by grow
    const bar = async (grow) => { const l = glyphLayer(e, { text: 'I', font: '900 80px "Arial Black"', position: [110, 70], color: [1, 1, 1], grow }); const rb = await draw(l); l.destroy(); return rb; };
    const I0 = await bar(0), xs0 = edgesX(I0, 70), ys0 = edgesY(I0, Math.round((xs0[0] + xs0[1]) / 2));
    for (const g of [3, -2]) {
      const Ig = await bar(g), xs = edgesX(Ig, 70), ys = edgesY(Ig, Math.round((xs0[0] + xs0[1]) / 2));
      const moved = [xs0[0] - xs[0], xs[1] - xs0[1], ys0[0] - ys[0], ys[1] - ys0[1]];
      assert(xs.length === 2 && ys.length === 2 && moved.every((m) => Math.abs(m - g) < 0.25), `grow ${g}: the I's left, right, top and bottom edges moved ${f2(moved)} px (want ${g}; x ${f2(xs0)} → ${f2(xs)}, y ${f2(ys0)} → ${f2(ys)})`);
    }
    // a box: the grown ink fills what the plain fit fills. Canvas's ink box for these faces runs a pixel or more wide, so the
    // plain fit sits a little inside the box; the grown edge is then exactly the plain one, the fit shrunk by 2·grow, moved out
    // by grow: c + (e0 − c)·(span − 2g)/span ± g
    const outer = (rb, row) => { const xs = edgesX(rb, row), ys = edgesY(rb, Math.round((xs[0] + xs[1]) / 2)); return { xs, edges: [xs[0], xs[xs.length - 1], ys[0], ys[ys.length - 1]] }; };
    const predict = (b, e0, g) => e0.map((v, k) => { const lo = b[k < 2 ? 0 : 1], hi = b[k < 2 ? 2 : 3], c = (lo + hi) / 2; return c + (v - c) * (hi - lo - 2 * g) / (hi - lo) + (k % 2 ? g : -g); });
    const box = [40, 20, 180, 120];
    let ref = null;
    for (const g of [0, 4, -2]) {
      const l = glyphLayer(e, { text: 'H', font: '900 200px "Arial Black"', box, color: [1, 1, 1], grow: g });
      const { xs, edges } = outer(await draw(l), 45);
      l.destroy();
      const stem = xs[1] - xs[0];
      if (g === 0) {
        ref = { edges, stem };
        assert(xs.length === 4 && edges.every((v, k) => Math.abs(v - box[[0, 2, 1, 3][k]]) < 1.25), `grow 0: the H's outer edges ${f2(edges)} sit on the box ${box}`);
        continue;
      }
      const want = predict(box, ref.edges, g);
      assert(xs.length === 4 && edges.every((v, k) => Math.abs(v - want[k]) < 0.25), `grow ${g}: the H's outer edges ${f2(edges)}, want ${f2(want)} (grow 0: ${f2(ref.edges)})`);
      const stemWant = ref.stem * (box[2] - box[0] - 2 * g) / (box[2] - box[0]) + 2 * g;
      assert(Math.abs(stem - stemWant) < 0.3, `grow ${g}: the left stem is ${stem.toFixed(2)} px wide, want ${stemWant.toFixed(2)} (${ref.stem.toFixed(2)} at grow 0)`);
    }
    // a 400 px I stretched into a 40 × 30 box (0.08 target px per atlas px down, 0.4 across): the field reaches ten times as
    // far, so grow still lands (an I: a grown H closes its counter at 6 px, and its outline then dips over it, as it should)
    const fbox = [90, 50, 130, 80], farOpts = { text: 'I', font: '900 400px "Arial Black"', box: fbox, color: [1, 1, 1] };
    const flat = glyphLayer(e, farOpts), far0 = outer(await draw(flat), 57).edges;
    flat.destroy();
    const far = glyphLayer(e, { ...farOpts, grow: 3 });
    const far3 = outer(await draw(far), 57).edges, want3 = predict(fbox, far0, 3);
    assert(far.spread >= (3 + 2) / 0.12 && far3.every((v, k) => Math.abs(v - want3[k]) < 0.25),
      `a 400 px I in a 40 × 30 box, grow 3: spread ${far.spread} atlas px, outer edges ${f2(far3)}, want ${f2(want3)} (grow 0: ${f2(far0)})`);
    // a driver growing past the field rebuilds it (in steps of 8 atlas px) and still keeps the box
    const before = far.spread;
    far.set({ grow: 6 });
    const far6 = outer(await draw(far), 57).edges, want6 = predict(fbox, far0, 6);
    assert(far.spread > before && far6.every((v, k) => Math.abs(v - want6[k]) < 0.25), `grow 6: spread ${before} → ${far.spread}, outer edges ${f2(far6)}, want ${f2(want6)}`);
    far.destroy();
    // without grow the field is what it was (K's grid letters, Consolas 200 px into 19 × 26 px boxes with a 0.8 outline,
    // keep their spread 8); with it, the reach follows the fit (here 0.18 target px per atlas px: 2 px of grow need ~40)
    const kbox = { text: 'K', font: '700 200px Consolas', box: [100, 50, 119, 76], color: [1, 1, 1], outline: 0.8, outlineColor: [1, 1, 1] };
    const kPlain = glyphLayer(e, kbox), kGrown = glyphLayer(e, { ...kbox, grow: 2 }), kAsked = glyphLayer(e, { ...kbox, spread: 24, grow: 2 });
    assert(kPlain.spread === 8 && kGrown.spread >= 36 && kAsked.spread === kGrown.spread,
      `spread: ${kPlain.spread} without grow (8), ${kGrown.spread} with grow 2 (≥ 36), ${kAsked.spread} when 24 was asked (raised to what grow needs)`);
    kPlain.destroy(); kGrown.destroy(); kAsked.destroy();
    // the distance output grows the same edge: its zero where coverage passes ½
    const dist = glyphLayer(e, { text: 'I', font: '900 80px "Arial Black"', position: [110, 70], grow: 3, output: 'distance' });
    const D = await draw(dist), cov3 = edgesX(await bar(3), 70);
    let xd = -1; for (let x = 1; x < W; x++) { const d0 = texel(D, x - 1, 70)[0], d1 = texel(D, x, 70)[0]; if (d0 > 0 && d1 <= 0) { xd = x - 0.5 + d0 / (d0 - d1); break; } }
    assert(Math.abs(xd - cov3[0]) < 0.35, `distance output, grow 3: zero at x ${xd.toFixed(2)}, coverage ½ at ${cov3[0].toFixed(2)}`);
    dist.destroy();
    // what cannot grow says so
    let threw = null;
    const bmp = glyphLayer(e, { text: 'I', font: '700 40px Arial', mode: 'bitmap', grow: 2 }), bout = persistent(e, 'bitmap', 'rgba16float', W, H);
    const bg = e.beginFrame({ frame: 0, time: 0 }, null, { offscreen: true });
    try { bmp.render(bg, { target: bg.import('out', bout), load: 'clear' }); } catch (err) { threw = err; }
    bg.pass('noop', { color: [{ handle: bg.canvas }] }, () => {});
    e.endFrame(bg); bout.destroy(); bmp.destroy();
    assert(threw && /grow needs mode 'sdf'/.test(threw.message), threw?.message);
    threw = null;
    try { glyphLayer(e, { text: 'I', font: '700 40px Arial', box: [0, 0, 10, 30], grow: 6 }); } catch (err) { threw = err; }
    assert(threw && /grow 6 px leaves no room in the box/.test(threw.message), threw?.message);
  },
};
