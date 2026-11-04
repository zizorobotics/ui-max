// type & chrome: per-glyph layout, the glyph layer, jump-flooded distance fields, extruded letters, environment
// reflections, glint and the Amiga palette. Names start with "type:" or "chrome:" (--filter type / chrome).
import { engine, assert, near, texel } from './harness.js';
import { Texture, TextureUsage as T, Camera, primitives, Mesh } from '../../lib/engine/index.js';
import { sdfPass } from '../../lib/engine/sdf.js';
import { litPipeline } from '../../lib/engine/shading.js';
import { layoutText, fontMeasure, fontAvailable, DISPLAY_FONTS, glyphLayer } from '../../lib/engine/text.js';
import { textSDF, jumpFloodSDF, jumpFlood, text3d, glint, amiga, readChannel, maskSDF } from '../../lib/engine/textsdf.js';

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
function expectedHorizonRow(cam, x, W, H) {
  cam.update(W / H);
  let prev = null;
  for (let y = 0; y < H; y++) {
    const { origin: o, dir: d } = cam.ray(x + 0.5, y + 0.5, W, H);
    const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1, disc = b * b - c;
    if (disc < 0) { prev = null; continue; }
    const t = -b - Math.sqrt(disc), p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const dn = d[0] * p[0] + d[1] * p[1] + d[2] * p[2], ry = d[1] - 2 * dn * p[1];
    if (prev != null && prev > 0 && ry <= 0) return y - 1 + prev / (prev - ry);
    prev = ry;
  }
  return -1;
}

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
};
