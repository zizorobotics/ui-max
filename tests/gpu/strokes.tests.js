// Strokes (lib/engine/strokes.js) and the paper compositor (lib/engine/paper.js). Every name starts with
// "strokes:" or "paper:"; run alone with `node tools/test-gpu.mjs --module strokes`.
import { engine, assert, near, texel } from './harness.js';

const lib = async () => ({ ...(await import('../../lib/engine/strokes.js')), ...(await import('../../lib/engine/index.js')) });

// draw a strokes system (or options for one) into a fresh rgba16float target; returns the raw readback
async function draw(e, sys, { w = 64, h = 64, camera = null, clear = [0, 0, 0, 1], frame = 0, keep = false } = {}) {
  const { strokes, Texture } = await lib();
  const s = sys?.render ? sys : strokes(e, sys);
  const out = new Texture(e, { label: 'strokes-test', width: w, height: h, format: 'rgba16float' });
  const g = e.beginFrame({ frame, time: frame / 30, seed: 1, phase: 0 }, camera, { width: w, height: h, offscreen: true });
  s.render(g, { target: g.import('out', out), load: 'clear', clear });
  const rb = e.readback(out, { raw: true });
  e.endFrame(g);
  await e.shaders.check();
  const r = await rb;
  out.destroy();
  if (!keep && !sys?.render) s.destroy();
  return r;
}
// strokes (white on black) → an ink coverage texture → paper(); returns paper's output, raw
async function paperRun(e, strokesOpts, params, { w = 64, h = 64, frame = 0, seed = 1 } = {}) {
  const { strokes } = await lib();
  const { paper } = await import('../../lib/engine/paper.js');
  const list = strokesOpts ? [].concat(strokesOpts).map((o) => strokes(e, o)) : [];
  const g = e.beginFrame({ frame, time: frame / 30, seed, phase: 0 }, null, { width: w, height: h, offscreen: true });
  const cov = g.texture('ink');
  if (list.length) list.forEach((s, k) => s.render(g, { target: cov, load: k ? 'load' : 'clear', clear: [0, 0, 0, 1] }));
  else g.pass('no ink', { color: [{ handle: cov, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, () => {});
  const out = g.pin(paper(g, cov, params));
  const rb = e.readback(out, { raw: true });
  e.endFrame(g);
  await e.shaders.check();
  list.forEach((s) => s.destroy());
  return rb;
}
// a document system (or any drawable with render(graph, io)) rendered with a frame clock t
async function drawSys(e, sys, t = { frame: 0, phase: 0, time: 0, params: {} }, { w = 64, h = 64, clear = { r: 0, g: 0, b: 0, a: 1 } } = {}) {
  const { Texture } = await lib();
  const out = new Texture(e, { label: 'strokes-sys', width: w, height: h, format: 'rgba16float' });
  const g = e.beginFrame({ frame: t.frame ?? 0, time: t.time ?? 0, seed: 1, phase: t.phase ?? 0 }, null, { width: w, height: h, offscreen: true });
  sys.render(g, { target: g.import('out', out), load: 'clear', clear, depth: null, t, ref: () => null });
  const rb = e.readback(out, { raw: true });
  e.endFrame(g);
  await e.shaders.check();
  const r = await rb;
  out.destroy();
  return r;
}
// the exact share of pixel (px, py) inside an ellipse (centre c, radii rx, ry, tilt ang radians): the CPU twin of dot_cov
function ellipseCover(px, py, c, rx, ry, ang) {
  const arg = (p, q) => Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]);
  const tri = (p, q) => {
    const pp = p[0] ** 2 + p[1] ** 2, d = [q[0] - p[0], q[1] - p[1]], dd = d[0] ** 2 + d[1] ** 2;
    if (pp < 1e-14 || q[0] ** 2 + q[1] ** 2 < 1e-14) return 0;
    const a = (d[0] * p[0] + d[1] * p[1]) / dd, b = (pp - 1) / dd, det = a * a - b;
    if (det <= 0) return 0.5 * arg(p, q);
    const s = Math.max(0, -a - Math.sqrt(det)), t = Math.min(1, -a + Math.sqrt(det));
    if (t < 0 || s >= 1) return 0.5 * arg(p, q);
    const u = [p[0] + d[0] * s, p[1] + d[1] * s], v = [p[0] + d[0] * t, p[1] + d[1] * t];
    return 0.5 * arg(p, u) + 0.5 * (u[0] * v[1] - u[1] * v[0]) + 0.5 * arg(v, q);
  };
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const k = [[px, py], [px + 1, py], [px + 1, py + 1], [px, py + 1]].map(([x, y]) => { const vx = x - c[0], vy = y - c[1]; return [(vx * cs + vy * sn) / rx, (vy * cs - vx * sn) / ry]; });
  let s = 0; for (let i = 0; i < 4; i++) s += tri(k[i], k[(i + 1) % 4]);
  return Math.min(1, Math.abs(s) * rx * ry);
}
const boxSum = (rb, x0, y0, x1, y1, c = 0) => { let s = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s += v(rb, x, y, c); return s; };
const lin = (hex) => [0, 2, 4].map((k) => { const s = parseInt(hex.slice(1 + k, 3 + k), 16) / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
// ink coverage back out of paper's output: Beer–Lambert inverted on the red channel against a bare pixel of the same sheet
const inkAt = (rb, x, y, ink, bare = texel(rb, 1, 1)[0]) => Math.log(Math.max(texel(rb, x, y)[0], 1e-6) / bare) / Math.log(ink / bare);
const v = (rb, x, y, c = 0) => texel(rb, x, y)[c];
const colSum = (rb, x, c = 0) => { let s = 0; for (let y = 0; y < rb.height; y++) s += v(rb, x, y, c); return s; };
const rowSum = (rb, y, c = 0) => { let s = 0; for (let x = 0; x < rb.width; x++) s += v(rb, x, y, c); return s; };
const maxOf = (rb, c = 0) => { let m = -Infinity; for (let i = c; i < rb.data.length; i += 4) m = Math.max(m, rb.data[i]); return m; };
// the sub-pixel ink box of a region, as tools/boxes.py measures a reference: the edge pixels count by their coverage
function inkBox(rb, x0, y0, x1, y1, c = 0) {
  const cols = [], rows = [];
  for (let x = x0; x < x1; x++) { let m = 0; for (let y = y0; y < y1; y++) m = Math.max(m, v(rb, x, y, c)); cols.push(m); }
  for (let y = y0; y < y1; y++) { let m = 0; for (let x = x0; x < x1; x++) m = Math.max(m, v(rb, x, y, c)); rows.push(m); }
  const xs = cols.flatMap((m, k) => (m > 0.02 ? [k] : [])), ys = rows.flatMap((m, k) => (m > 0.02 ? [k] : []));
  if (!xs.length) return [NaN, NaN, NaN, NaN];
  const a = xs[0], b = xs[xs.length - 1], p = ys[0], q = ys[ys.length - 1];
  return [x0 + a + 1 - Math.min(cols[a], 1), y0 + p + 1 - Math.min(rows[p], 1), x0 + b + Math.min(cols[b], 1), y0 + q + Math.min(rows[q], 1)];
}
const f3 = (x) => (+x).toFixed(3);

export const tests = {
  async 'strokes: a 1 px line covers the pixels it names, coverage within 0.01 of the area it overlaps'() {
    const e = await engine(64, 64);
    const rb = await draw(e, { paths: [[[8, 20.25], [56, 20.25]], [[30.5, 28], [30.5, 60]]], width: 1, cap: 'butt' });
    // y = 20.25 with width 1 spans 19.75 .. 20.75: a quarter of row 19, three quarters of row 20
    assert(near(v(rb, 20, 19), 0.25, 0.01) && near(v(rb, 20, 20), 0.75, 0.01), `rows 19 / 20 at x 20: ${f3(v(rb, 20, 19))} / ${f3(v(rb, 20, 20))} (0.25 / 0.75)`);
    assert(v(rb, 20, 18) < 0.002 && v(rb, 20, 21) < 0.002, `rows 18 / 21 must be bare: ${f3(v(rb, 20, 18))} / ${f3(v(rb, 20, 21))}`);
    assert(near(v(rb, 30, 45), 1, 0.01) && v(rb, 29, 45) < 0.002 && v(rb, 31, 45) < 0.002, `x = 30.5: columns 29 / 30 / 31 = ${f3(v(rb, 29, 45))} / ${f3(v(rb, 30, 45))} / ${f3(v(rb, 31, 45))} (0 / 1 / 0)`);
    // butt ends land on the pixel edge: x 8..56 covers columns 8..55 fully, 7 and 56 not at all
    assert(near(v(rb, 8, 20), 0.75, 0.01) && near(v(rb, 55, 20), 0.75, 0.01) && v(rb, 7, 20) < 0.002 && v(rb, 56, 20) < 0.002, `butt ends at x 8 and 56: ${f3(v(rb, 7, 20))} ${f3(v(rb, 8, 20))} … ${f3(v(rb, 55, 20))} ${f3(v(rb, 56, 20))}`);
    // a diagonal 1 px line: each column holds √2 of coverage (the band's vertical cross-section)
    const d = await draw(e, { paths: [[[4, 4], [60, 60]]], width: 1 });
    for (const x of [20, 31, 44]) assert(near(colSum(d, x), Math.SQRT2, 0.005), `45° line, column ${x}: ${f3(colSum(d, x))} (√2 = 1.414)`);
    // and at an awkward slope the ink per column holds steady (no beading along a thin line)
    const s = await draw(e, { paths: [[[2, 9.3], [62, 47.1]]], width: 1 }), per = Math.hypot(60, 37.8) / 60, sums = [];
    for (let x = 6; x < 58; x++) sums.push(colSum(s, x));
    assert(Math.max(...sums.map((q) => Math.abs(q - per))) < 0.01, `slope 0.63: ink per column ${f3(Math.min(...sums))}..${f3(Math.max(...sums))} (${f3(per)})`);
  },

  async 'strokes: a 10 px round-cap line measures 10 px across and 10 px longer than its segment; butt and square ends'() {
    const e = await engine(64, 64);
    const round = await draw(e, { paths: [[[16, 32.5], [48, 32.5]]], width: 10, cap: 'round' });
    assert(near(colSum(round, 32), 10, 0.02), `width across: ${f3(colSum(round, 32))} (10)`);
    assert(near(rowSum(round, 32), 42, 0.05), `length through the centre: ${f3(rowSum(round, 32))} (32 + 2 × 5 = 42)`);
    const butt = await draw(e, { paths: [[[16, 32.5], [48, 32.5]]], width: 10, cap: 'butt' });
    assert(near(rowSum(butt, 32), 32, 0.05) && near(colSum(butt, 32), 10, 0.02), `butt: length ${f3(rowSum(butt, 32))} (32), width ${f3(colSum(butt, 32))}`);
    const sq = await draw(e, { paths: [[[16, 32.5], [48, 32.5]]], width: 10, cap: 'square' });
    assert(near(rowSum(sq, 32), 42, 0.05) && near(v(sq, 11, 28), 1, 0.01) && v(sq, 10, 28) < 0.002, `square: length ${f3(rowSum(sq, 32))} (42), corner pixel (11, 28) ${f3(v(sq, 11, 28))} (1), (10, 28) ${f3(v(sq, 10, 28))} (0)`);
    assert(v(round, 11, 28) < 0.3, `a round cap leaves the square's corner mostly bare: ${f3(v(round, 11, 28))}`);
  },

  async 'strokes: joins never darken a translucent stroke (round, miter, bevel; zigzag, near-hairpin, closed square, circle) and leave no holes'() {
    const e = await engine(64, 64);
    const shapes = {
      zigzag: [[6, 56], [18, 8], [30, 56], [42, 8], [58, 56]],
      nearHairpin: [[6, 26], [58, 28], [6, 34]],
      square: { points: [[12, 12], [52, 12], [52, 52], [12, 52]], closed: true },
      steps: [[6, 40], [20, 40], [20, 26], [34, 26], [34, 12], [58, 12]],
    };
    for (const join of ['round', 'miter', 'bevel']) {
      for (const [name, path] of Object.entries(shapes)) {
        for (const blend of ['alpha', 'additive']) {
          const rb = await draw(e, { paths: [path], width: 7, join, opacity: 0.5, blend, miterLimit: 10 });
          const m = maxOf(rb);
          assert(m <= 0.5 + 0.002, `${name}, ${join} joins, ${blend}: brightest pixel ${f3(m)} (0.5: drawn once)`);
        }
      }
      // no holes: every vertex of the zigzag and the square's corners sit under full (0.5) coverage
      const z = await draw(e, { paths: [shapes.zigzag], width: 7, join, opacity: 0.5 });
      for (const [x, y] of [[18, 10], [30, 54], [42, 10], [24, 32], [36, 32]]) assert(near(v(z, x, y), 0.5, 0.004), `zigzag ${join}: (${x}, ${y}) = ${f3(v(z, x, y))} (0.5)`);
      const s = await draw(e, { paths: [shapes.square], width: 7, join, opacity: 0.5 });
      for (const [x, y] of [[12, 12], [51, 12], [51, 51], [12, 51], [32, 12], [12, 32]]) assert(near(v(s, x, y), 0.5, 0.004), `square ${join}: (${x}, ${y}) = ${f3(v(s, x, y))} (0.5)`);
    }
    // a circle of many short segments and a dense spiral: one coverage everywhere
    const c = await draw(e, { generate: [{ shape: 'circle', center: [32, 32], radius: 20 }], width: 5, opacity: 0.5 });
    assert(maxOf(c) <= 0.502 && near(v(c, 52, 32), 0.5, 0.004) && near(v(c, 32, 12), 0.5, 0.004), `circle: max ${f3(maxOf(c))}, on the ring ${f3(v(c, 52, 32))} / ${f3(v(c, 32, 12))}`);
    const sp = await draw(e, { generate: [{ shape: 'spiral', center: [32, 32], radius: 28, inner: 4, turns: 3 }], width: 3, opacity: 0.5, join: 'miter' });
    assert(maxOf(sp) <= 0.502, `spiral: max ${f3(maxOf(sp))}`);
    // separate strokes still pile up where they cross (alpha over alpha: 0.75)
    const x = await draw(e, { paths: [[[4, 32.5], [60, 32.5]], [[32.5, 4], [32.5, 60]]], width: 5, opacity: 0.5 });
    assert(near(v(x, 32, 32), 0.75, 0.004), `two strokes crossing: ${f3(v(x, 32, 32))} (0.5 over 0.5 = 0.75)`);
  },

  async 'strokes: dashes give the asked on / off lengths along the path, and dashOffset slides them'() {
    const e = await engine(128, 32);
    const rb = await draw(e, { paths: [[[4, 16.5], [124, 16.5]]], width: 2, cap: 'butt', dash: [10, 6] }, { w: 128, h: 32 });
    const row = Array.from({ length: 128 }, (_, x) => v(rb, x, 16));
    for (let k = 0; k < 7; k++) {
      const x0 = 4 + 16 * k;
      let on = 0; for (let x = x0; x < x0 + 16; x++) on += row[x];
      assert(near(on, 10, 0.05), `period ${k}: ${f3(on)} px of ink (10 on, 6 off)`);
      assert(near(row[x0], 1, 0.01) && near(row[x0 + 9], 1, 0.01) && row[x0 + 10] < 0.002 && row[x0 + 15] < 0.002, `period ${k}: dash covers x ${x0}..${x0 + 9}, gap ${x0 + 10}..${x0 + 15}`);
    }
    const shifted = await draw(e, { paths: [[[4, 16.5], [124, 16.5]]], width: 2, cap: 'butt', dash: [10, 6], dashOffset: 5 }, { w: 128, h: 32 });
    assert(near(v(shifted, 4 + 4, 16), 1, 0.01) && v(shifted, 4 + 5, 16) < 0.002 && near(v(shifted, 4 + 11, 16), 1, 0.01), `offset 5: dash ends at x 9, the next starts at x 15: ${f3(v(shifted, 8, 16))} ${f3(v(shifted, 9, 16))} ${f3(v(shifted, 15, 16))}`);
    // round dash caps: a [0, 8] pattern is a row of dots, each a full disc of the pen's width
    const dots = await draw(e, { paths: [[[4, 16.5], [124, 16.5]]], width: 4, cap: 'round', dash: [0, 8] }, { w: 128, h: 32 });
    let ink = 0; for (let y = 0; y < 32; y++) for (let x = 2; x < 126; x++) ink += v(dots, x, y);
    assert(near(ink / 16, Math.PI * 4, 0.6), `dots: ${f3(ink / 16)} px² each (π·2² = 12.57)`);
  },

  async 'strokes: trim [0, 0.5] draws exactly the first half; stagger 1 draws the paths one after another'() {
    const e = await engine(128, 32);
    const rb = await draw(e, { paths: [[[10, 16.5], [110, 16.5]]], width: 2, cap: 'butt', trim: [0, 0.5] }, { w: 128, h: 32 });
    assert(near(rowSum(rb, 16), 50, 0.05) && near(v(rb, 59, 16), 1, 0.01) && v(rb, 60, 16) < 0.002, `trim to half: ${f3(rowSum(rb, 16))} px (50), ends between x 59 and 60`);
    const late = await draw(e, { paths: [[[10, 16.5], [110, 16.5]]], width: 2, cap: 'butt', trim: [0.25, 0.75] }, { w: 128, h: 32 });
    assert(near(rowSum(late, 16), 50, 0.05) && v(late, 34, 16) < 0.002 && near(v(late, 35, 16), 1, 0.01), `trim [0.25, 0.75]: ${f3(rowSum(late, 16))} px from x 35`);
    const two = { paths: [[[10, 8.5], [110, 8.5]], [[10, 24.5], [110, 24.5]]], width: 2, cap: 'butt', stagger: 1 };
    const half = await draw(e, { ...two, trim: [0, 0.5] }, { w: 128, h: 32 });
    assert(near(rowSum(half, 8), 100, 0.05) && rowSum(half, 24) < 0.01, `stagger 1 at 0.5: first ${f3(rowSum(half, 8))} (100), second ${f3(rowSum(half, 24))} (0)`);
    const most = await draw(e, { ...two, trim: [0, 0.75] }, { w: 128, h: 32 });
    assert(near(rowSum(most, 24), 50, 0.05), `stagger 1 at 0.75: the second path is half drawn, ${f3(rowSum(most, 24))} (50)`);
    const none = await draw(e, { ...two, trim: [0, 0] }, { w: 128, h: 32 });
    assert(maxOf(none) < 0.002, 'trim [0, 0] draws nothing, not even a cap');
  },

  async 'strokes: a world-space line keeps its pixel width at two camera distances'() {
    const e = await engine(64, 64);
    const { Camera, strokes } = await lib();
    const s = strokes(e, { space: 'world', paths: [[[-0.6, 0, 0], [0.6, 0, 0]]], width: 4, cap: 'butt' });
    const widths = [], lengths = [];
    for (const dist of [3, 6]) {
      const cam = new Camera({ fov: 40 }); cam.lookAt([0, 0, dist], [0, 0, 0]);
      const rb = await draw(e, s, { camera: cam });
      widths.push(colSum(rb, 32)); lengths.push(rowSum(rb, 31) + rowSum(rb, 32));
    }
    assert(near(widths[0], 4, 0.03) && near(widths[1], 4, 0.03), `pixel width at distance 3 and 6: ${widths.map(f3)} (4)`);
    assert(near(lengths[0] / lengths[1], 2, 0.1), `the line itself shrinks with distance: ${lengths.map(f3)} (ratio ${f3(lengths[0] / lengths[1])} ≈ 2)`);
    s.destroy();
  },

  async 'strokes: pixel-space strokes land on their pixels under any camera, and a stage2d world stroke lands with them'() {
    const e = await engine(64, 64);
    const { Camera, strokes } = await lib();
    const px = strokes(e, { paths: [[[10, 20.5], [50, 20.5]]], width: 1, cap: 'butt' });
    const flat = new Camera(); flat.stage2d(64, 64);
    const orbit = new Camera({ fov: 70 }); orbit.orbit({ turns: 0.3, radius: 5, height: 2 });
    const a = await draw(e, px, { camera: flat }), b = await draw(e, px, { camera: orbit });
    let diff = 0; for (let i = 0; i < a.data.length; i++) diff = Math.max(diff, Math.abs(a.data[i] - b.data[i]));
    assert(diff === 0 && near(v(a, 30, 20), 1, 0.01), `pixel strokes ignore the camera (max diff ${diff}), row 20 = ${f3(v(a, 30, 20))}`);
    // particles' convention on a 2D stage: world (x, −y) is pixel (x, y)
    const world = strokes(e, { space: 'world', paths: [[[10, -20.5, 0], [50, -20.5, 0]]], width: 1, cap: 'butt' });
    const c = await draw(e, world, { camera: flat });
    let d2 = 0; for (let i = 0; i < a.data.length; i++) d2 = Math.max(d2, Math.abs(a.data[i] - c.data[i]));
    assert(d2 < 0.002, `world (x, −y, 0) under stage2d matches pixel (x, y): max diff ${f3(d2)}`);
    // stage: a drawing written for 64 × 64 rendered at 128 × 128 doubles, widths included
    const st = strokes(e, { paths: [[[10, 20.5], [50, 20.5]]], width: 1, cap: 'butt', stage: [64, 64] });
    const big = await draw(e, st, { w: 128, h: 128 });
    assert(near(colSum(big, 60), 2, 0.02) && near(v(big, 60, 40), 1, 0.01) && near(v(big, 60, 41), 1, 0.01), `stage 64 at 128 px: width ${f3(colSum(big, 60))} (2) on rows 40–41`);
    for (const s of [px, world, st]) s.destroy();
  },

  async 'strokes: a miter join reaches its point; past miterLimit it bevels; round joins round off'() {
    const e = await engine(64, 64);
    // a right angle at (40.5, 20.5): the miter's outer corner is the square corner at (45.5, 15.5); pixel (44, 16)
    // sits a pixel inside it, outside both the round join (5.66 px from the joint) and the bevel's cut
    const corner = [[10.5, 20.5], [40.5, 20.5], [40.5, 56]];
    const miter = await draw(e, { paths: [corner], width: 10, join: 'miter', cap: 'butt' });
    const round = await draw(e, { paths: [corner], width: 10, join: 'round', cap: 'butt' });
    const bevel = await draw(e, { paths: [corner], width: 10, join: 'bevel', cap: 'butt' });
    assert(near(v(miter, 44, 16), 1, 0.01) && near(v(miter, 45, 15), 0.5, 0.02), `miter fills the corner: (44, 16) ${f3(v(miter, 44, 16))} (1), the corner pixel (45, 15) ${f3(v(miter, 45, 15))} (0.5)`);
    assert(v(round, 44, 16) < 0.01 && v(bevel, 44, 16) < 0.01, `round ${f3(v(round, 44, 16))} and bevel ${f3(v(bevel, 44, 16))} leave (44, 16) bare`);
    assert(near(v(bevel, 42, 18), 1, 0.01) && near(v(round, 43, 17), 1, 0.01) && v(bevel, 43, 17) < 0.01, `inside the bevel ${f3(v(bevel, 42, 18))} and the round join ${f3(v(round, 43, 17))}: full; past the bevel's cut ${f3(v(bevel, 43, 17))}`);
    // a 30° turn: miter ratio 1/sin(15°) = 3.86. Limit 4 keeps the miter (its tip reaches far); limit 3 bevels it
    const sharp = [[6, 48.5], [40, 48.5], [40 - 28 * Math.cos(Math.PI / 6), 48.5 - 28 * Math.sin(Math.PI / 6)]];
    const tipKept = await draw(e, { paths: [sharp], width: 6, join: 'miter', miterLimit: 4, cap: 'butt' });
    const tipCut = await draw(e, { paths: [sharp], width: 6, join: 'miter', miterLimit: 3, cap: 'butt' });
    let reachK = 0, reachC = 0;
    for (let x = 40; x < 64; x++) { if (colSum(tipKept, x) > 0.05) reachK = x; if (colSum(tipCut, x) > 0.05) reachC = x; }
    assert(reachK >= 50 && reachC <= 43, `the miter tip reaches x ${reachK} (≈ 51); bevelled it stops at x ${reachC} (≈ 42)`);
  },

  async 'strokes: hairlines thinner than 1 px stay continuous and fade with their width'() {
    const e = await engine(64, 64);
    for (const width of [0.25, 0.5, 0.8]) {
      const rb = await draw(e, { paths: [[[4, 10], [60, 50]]], width });
      const sums = [];
      for (let x = 8; x < 56; x++) sums.push(colSum(rb, x));
      const expect = width * Math.hypot(56, 40) / 56;   // ink per column of a band of that width at this slope
      const lo = Math.min(...sums), hi = Math.max(...sums);
      assert(lo > expect * 0.98 && hi < expect * 1.02, `width ${width}: ink per column ${f3(lo)}..${f3(hi)} (${f3(expect)}): continuous, no gaps, no beading`);
    }
  },

  async 'strokes: set() changes numbers without a rebuild; a new drawing rebuilds; tremor is seeded and still unless it boils'() {
    const e = await engine(64, 64);
    const { strokes } = await lib();
    const s = strokes(e, { paths: [[[8, 32], [56, 32]]], width: 2, tremor: { amp: 2, wavelength: 20 } });
    const buf = s.pointsBuf;
    s.set({ width: 3, opacity: 0.7, trim: [0, 0.4], dash: [4, 2], color: '#ff0000' });
    assert(s.pointsBuf === buf, 'numbers rebuild nothing');
    const a = await draw(e, s), b = await draw(e, s, { frame: 7 });
    let same = true; for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) same = false;
    assert(same, 'tremor without boil is still from frame to frame');
    s.set({ trim: [0, 1], dash: null, opacity: 1, color: [1, 1, 1] });
    const c = await draw(e, s);
    // the wobble moves the line off y = 32 by up to ~amp somewhere along it
    let maxOff = 0;
    for (let x = 10; x < 54; x++) { let m = 0, my = 0; for (let y = 0; y < 64; y++) { const t = v(c, x, y); m += t; my += t * (y + 0.5); } if (m > 0) maxOff = Math.max(maxOff, Math.abs(my / m - 32)); }
    assert(maxOff > 0.6 && maxOff < 3.5, `tremor amp 2 moves the centreline by up to ${f3(maxOff)} px`);
    s.set({ tremor: { boil: 8 } });
    const d0 = await draw(e, s, { frame: 0 }), d1 = await draw(e, s, { frame: 8 });
    let moved = 0; for (let i = 0; i < d0.data.length; i++) moved = Math.max(moved, Math.abs(d0.data[i] - d1.data[i]));
    assert(moved > 0.2, `boil 8 fps: a new hand a third of a second later (max change ${f3(moved)})`);
    s.set({ paths: [[[8, 16], [56, 16]]] });
    assert(s.pointsBuf !== buf, 'a new drawing rebuilds the buffers');
    s.destroy();
  },

  async 'strokes: the document system takes live values each frame and draws in the document\'s pixels at any render size'() {
    const e = await engine(64, 64);
    const { strokesSystem, Texture } = await lib();
    // a 64 × 64 document rendered at 2× (a master tier): the drawing scales with it, widths included
    const sys = strokesSystem({ engine: e, baseWidth: 64, baseHeight: 64, width: 128, height: 128 }, { paths: [[[10, 20.5], [50, 20.5]]], width: 1, cap: 'butt', into: 'hdr' }, { name: 'figure' });
    const buf = sys.strokes.pointsBuf;
    sys.set({ trim: [0, 0.5], width: 2, opacity: 0.5 });
    assert(sys.strokes.pointsBuf === buf && sys.depth === false, 'live numbers rebuild nothing; no depth unless occlude');
    const out = new Texture(e, { label: 'doc-out', width: 128, height: 128, format: 'rgba16float' });
    const g = e.beginFrame({ frame: 0, time: 0, seed: 1 }, null, { width: 128, height: 128, offscreen: true });
    sys.render(g, { target: g.import('out', out), load: 'clear', clear: { r: 0, g: 0, b: 0, a: 1 }, depth: null, t: { frame: 0 }, ref: () => null });
    const rb = e.readback(out, { raw: true }); e.endFrame(g); await e.shaders.check();
    const r = await rb;
    assert(near(rowSum(r, 40), 0.5 * 40, 0.05) && near(colSum(r, 30), 0.5 * 4, 0.01), `trimmed to half (x 20..60 at 2×), 4 px wide at opacity 0.5: row ${f3(rowSum(r, 40))} (20), column ${f3(colSum(r, 30))} (2)`);
    assert(strokesSystem({ engine: e, baseWidth: 64, baseHeight: 64 }, { paths: [], occlude: true }).depth === true, 'occlude asks the document for its depth');
    sys.destroy(); out.destroy();
  },

  async 'strokes: world strokes drawn with a depth attachment hide behind nearer surfaces and show in front of them'() {
    const e = await engine(64, 64);
    const { strokes, Texture, Mesh, InstanceBuffer, primitives, Camera, mat4 } = await lib();
    const { litPipeline, lights } = await import('../../lib/engine/shading.js');
    const cam = new Camera({ fov: 50 }); cam.lookAt([0, 0, 4], [0, 0, 0]);
    const wall = new Mesh(e, { label: 'wall', ...primitives.box(2, 3, 0.1) });
    const inst = new InstanceBuffer(e, 1); inst.set(0, mat4.translation(mat4.create(), [-1, 0, 0]), [1, 1, 1, 1]); inst.upload();   // the left half of the view
    const lit = litPipeline(e, { material: { albedo: [0, 0, 0], emissive: [0.25, 0.25, 0.25] }, lights: [lights.ambient([0, 0, 0])] });
    const run = async (z) => {
      const line = strokes(e, { space: 'world', paths: [[[-1.5, 0, z], [1.5, 0, z]]], width: 3, color: [1, 1, 1] });
      const out = new Texture(e, { label: 'occlude-out', width: 64, height: 64, format: 'rgba16float' });
      const g = e.beginFrame({ frame: 0, time: 0, seed: 1 }, cam, { width: 64, height: 64, offscreen: true });
      const h = g.import('out', out), zb = g.depthTexture('z');
      g.pass('wall', { color: [{ handle: h, clear: { r: 0, g: 0, b: 0, a: 1 } }], depth: { handle: zb } }, (pass) => lit.draw(pass, wall, inst));
      line.render(g, { target: h, depth: zb, load: 'load' });
      const rb = e.readback(out, { raw: true }); e.endFrame(g); await e.shaders.check();
      const r = await rb; line.destroy(); out.destroy(); return r;
    };
    const behind = await run(-1), front = await run(1);
    assert(near(v(behind, 20, 32), 0.25, 0.01) && near(v(behind, 50, 32), 1, 0.01), `behind the wall: hidden on it (${f3(v(behind, 20, 32))}, the wall's 0.25), drawn beside it (${f3(v(behind, 50, 32))})`);
    assert(near(v(front, 20, 32), 1, 0.01), `in front of the wall: drawn over it (${f3(v(front, 20, 32))})`);
  },

  async 'strokes: 10k strokes / 1M points draw in a couple of ms at 1280×720'() {
    const e = await engine(64, 64);
    const { strokes, Texture } = await lib();
    if (!e.profiler.enabled) return;   // no timestamp queries on this adapter: nothing to measure
    const rng = (() => { let s = 7; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
    const paths = [];
    for (let k = 0; k < 10000; k++) {
      const x0 = rng() * 1280, y0 = rng() * 720, a = rng() * Math.PI * 2, pts = [];
      for (let i = 0; i < 100; i++) pts.push([x0 + Math.cos(a + i * 0.03) * i * 0.9, y0 + Math.sin(a + i * 0.03) * i * 0.9]);
      paths.push(pts);
    }
    const s = strokes(e, { paths, width: 1.2, color: [1, 1, 1], opacity: 0.6 });
    assert(s.stats.points === 1e6 && s.stats.segments === 990000, `${s.stats.points} points, ${s.stats.segments} segments`);
    const out = new Texture(e, { label: 'perf', width: 1280, height: 720, format: 'rgba16float' });
    let ms = [];
    for (let f = 0; f < 12; f++) {
      const g = e.beginFrame({ frame: f, time: 0, seed: 1 }, null, { width: 1280, height: 720, offscreen: true });
      s.render(g, { target: g.import('out', out), load: 'clear', clear: [0, 0, 0, 1], name: 'strokes: perf' });
      e.endFrame(g);
      await e.device.queue.onSubmittedWorkDone();
      await new Promise((r) => setTimeout(r, 20));
      if (f > 3 && e.profiler.last['strokes: perf'] != null) ms.push(e.profiler.last['strokes: perf']);
    }
    await e.shaders.check();
    ms = ms.sort((a, b) => a - b);
    const med = ms[Math.floor(ms.length / 2)];
    console.warn(`[strokes perf] 10k strokes / 1M points at 1280x720: ${med?.toFixed(3)} ms GPU (median of ${ms.length})`);
    assert(med != null && med < 6, `GPU time ${med?.toFixed(3)} ms (target ≈ 2 ms; fails above 6 ms)`);
    out.destroy(); s.destroy();
  },

  async 'strokes: each moves every path by its own value (i, n): functions in code, drivers in a document, no rebuild'() {
    const e = await engine(64, 64);
    const { strokes, strokesSystem } = await lib();
    const { DriverSet } = await import('../../lib/engine/drivers.js');
    // four rules 4 px apart; each.offset pushes path i down by 8·i/n more: centres land on rows 8, 14, 20, 26
    const lines = [0, 1, 2, 3].map((k) => [[8, 8.5 + 4 * k], [56, 8.5 + 4 * k]]);
    const s = strokes(e, { paths: lines, width: 1, cap: 'butt', each: { offset: (i, n) => [0, 8 * i / n] } });
    const buf = s.pointsBuf, a = await draw(e, s, { keep: true });
    for (const [k, row] of [[0, 8], [1, 14], [2, 20], [3, 26]]) assert(near(rowSum(a, row), 48, 0.05), `function offset: path ${k} on row ${row}: ${f3(rowSum(a, row))} (48)`);
    assert(rowSum(a, 12) < 0.01 && rowSum(a, 16) < 0.01, 'nothing left where paths 1 and 2 were drawn');
    s.set({ each: { offset: [3, 0] } });
    const b = await draw(e, s, { keep: true });
    assert(s.pointsBuf === buf && near(v(b, 10, 8), 0, 0.002) && near(v(b, 11, 8), 1, 0.01) && near(rowSum(b, 20), 48, 0.05), `a new each moves without a rebuild: column 10 ${f3(v(b, 10, 8))}, 11 ${f3(v(b, 11, 8))}`);
    s.destroy();
    // the document's way: the spec as written (raw) holds an expression per element; i, n and phase are read per path
    const D = new DriverSet({ seed: 1 });
    const spec = { generate: [{ shape: 'rings', center: [32, 32], radii: [5, 13, 21] }], width: 1, blend: 'max',
      each: { offset: [{ driver: 'expr', expr: '9 * i / n + 4 * phase' }, 0] } };
    const t0 = { frame: 0, time: 0, phase: 0, params: {} }, t1 = { frame: 15, time: 0.5, phase: 0.25, params: {} };
    const sys = strokesSystem({ engine: e, baseWidth: 64, baseHeight: 64, drivers: D }, D.resolve(spec, t0), { name: 'rings', raw: spec });
    const pbuf = sys.strokes.pointsBuf;
    const still = await draw(e, { generate: spec.generate, width: 1, blend: 'max' });
    for (const [t, shift] of [[t0, 0], [t1, 1]]) {
      sys.set(D.live(spec, t));
      const r = await drawSys(e, sys, t);
      // the same rings drawn where the wave should have put them (ring k at x 32 + 3k + 4·phase)
      const ref = await draw(e, { generate: [5, 13, 21].map((rad, k) => ({ shape: 'circle', center: [32 + 3 * k + shift, 32], radius: rad })), width: 1, blend: 'max' });
      let diff = 0, moved = 0;
      for (let i = 0; i < r.data.length; i++) { diff = Math.max(diff, Math.abs(r.data[i] - ref.data[i])); moved = Math.max(moved, Math.abs(r.data[i] - still.data[i])); }
      assert(diff < 2e-3 && moved > 0.5, `phase ${t.phase}: the waved rings match rings drawn at x 32, 35, 38 (+${shift}) to ${diff.toExponential(2)} (and differ from the still ones by ${f3(moved)})`);
    }
    assert(sys.strokes.pointsBuf === pbuf && sys.strokes.describe().moving === true, 'a live each rebuilds nothing; the system reports it moves');
    sys.destroy();
  },

  async 'strokes: "=formulas" read per tables, i, n, the clock and params once per element; a document passes them through'() {
    const e = await engine(64, 64);
    const { strokesSystem, strokes } = await lib();
    const { DriverSet } = await import('../../lib/engine/drivers.js');
    const D = new DriverSet({ seed: 1 });
    // four rules 12 px apart; per.dy nudges each by its own amount, the clock and the param k move them all, per.w widens the last
    const spec = { paths: [0, 1, 2, 3].map((k) => [[8, 8.5 + 12 * k], [56, 8.5 + 12 * k]]), width: 1, cap: 'butt',
      per: { dy: [0, 1, 2, 3], w: [1, 1, 1, 3] }, each: { offset: [0, '=dy + 2 * phase * k'], width: '=w' } };
    const t0 = { frame: 0, time: 0, phase: 0, params: { k: 1 } }, t1 = { frame: 15, time: 0.5, phase: 0.5, params: { k: 1 } };
    const resolved = D.resolve(spec, t0);
    assert(resolved.each.offset[1] === '=dy + 2 * phase * k' && D.live(spec, t1) === null, 'the document leaves formulas as they are and sees nothing live');
    const sys = strokesSystem({ engine: e, baseWidth: 64, baseHeight: 64, drivers: D }, resolved, { name: 'per', raw: spec, t0 });
    for (const [t, rows] of [[t0, [8, 21, 34]], [t1, [9, 22, 35]]]) {
      const r = await drawSys(e, sys, t);
      for (const row of rows) assert(near(rowSum(r, row), 48, 0.05), `phase ${t.phase}: a rule on row ${row}: ${f3(rowSum(r, row))} (48)`);
      const w = rows[2] + 13;   // the last rule, 3 px wide, centred on row w
      assert(near(rowSum(r, w - 1) + rowSum(r, w) + rowSum(r, w + 1), 3 * 48, 0.15), `phase ${t.phase}: per.w = 3 widens the last rule round row ${w}`);
    }
    sys.destroy();
    let msg = ''; try { strokes(e, { paths: [[[0, 0], [9, 9]]], each: { width: '=wobble * 2' } }, { clock: t0 }); } catch (err) { msg = err.message; }
    assert(/unknown name "wobble" \(i, n, phase/.test(msg) && /params k/.test(msg), `an unknown name lists what a formula can read: "${msg}"`);
  },

  async 'strokes: an item\'s own offset, rotate, scale, width, opacity, trim and colour win over each, about its own centre'() {
    const e = await engine(64, 64);
    const { strokes } = await lib();
    const s = strokes(e, { width: 1, cap: 'butt', each: { width: 1, opacity: 1 }, paths: [
      { points: [[8, 8.5], [56, 8.5]], trim: [0, 0.5] },                       // the first half: x 8..32
      { points: [[8, 16.5], [56, 16.5]], scale: 0.5 },                         // about its centre: x 20..44
      { points: [[8, 24.5], [56, 24.5]], opacity: 0.5, color: [1, 0, 0] },     // half-strength red
      { points: [[8, 40.5], [56, 40.5]], width: 3 },                           // its own width beats each.width
      { points: [[8, 52.5], [40, 52.5]], offset: [8, 4] },                     // x 16..48 on row 56
    ] });
    const r = await draw(e, s, { keep: true });
    assert(near(rowSum(r, 8), 24, 0.05) && v(r, 32, 8) < 0.002 && near(v(r, 31, 8), 1, 0.01), `trim [0, 0.5]: ${f3(rowSum(r, 8))} px (24), ends at x 32`);
    assert(near(rowSum(r, 16), 24, 0.05) && v(r, 19, 16) < 0.002 && near(v(r, 20, 16), 1, 0.01) && near(v(r, 43, 16), 1, 0.01) && v(r, 44, 16) < 0.002, `scale 0.5 about the centre: x 20..44, ${f3(rowSum(r, 16))} px`);
    assert(near(v(r, 30, 24, 0), 0.5, 0.01) && v(r, 30, 24, 1) < 0.002, `colour [1, 0, 0] at opacity 0.5: r ${f3(v(r, 30, 24, 0))} g ${f3(v(r, 30, 24, 1))}`);
    assert(near(colSum(r, 30) - (v(r, 30, 8) + v(r, 30, 16) + v(r, 30, 24)), 3 + 1, 0.05), `width 3 beats each.width 1: column ink ${f3(colSum(r, 30) - v(r, 30, 8) - v(r, 30, 16) - v(r, 30, 24))} (3 + the moved rule's 1)`);
    assert(near(rowSum(r, 56), 32, 0.05) && rowSum(r, 52) < 0.01 && v(r, 15, 56) < 0.002 && near(v(r, 16, 56), 1, 0.01), `offset [8, 4]: ${f3(rowSum(r, 56))} px on row 56 from x 16`);
    s.destroy();
    // rotate turns an element about its own centre (or origin); a rotated dot's tilt turns with it
    const t = strokes(e, { paths: [{ points: [[16, 32], [48, 32]], rotate: 90 }], width: 2, cap: 'butt' });
    const q = await draw(e, t);
    assert(near(colSum(q, 31), 32, 0.05) && near(colSum(q, 32), 32, 0.05) && rowSum(q, 20) < 2.01, `rotate 90 about the centre: a vertical rule, columns 31 / 32: ${f3(colSum(q, 31))} / ${f3(colSum(q, 32))}`);
    const o = strokes(e, { paths: [{ points: [[16, 32], [48, 32]], rotate: 90, origin: [16, 32] }], width: 2, cap: 'butt' });
    const p = await draw(e, o);
    assert(near(colSum(p, 15), 32, 0.05) && near(colSum(p, 16), 32, 0.05), `rotate 90 about origin [16, 32]: x 16 from y 32 down: ${f3(colSum(p, 15))} / ${f3(colSum(p, 16))}`);
    // errors name the element and the fix
    let msg = ''; try { strokes(e, { paths: [{ points: [[0, 0], [1, 1]], offset: 5 }] }); } catch (err) { msg = err.message; }
    assert(/paths\[0\]: offset must be \[x, y\]/.test(msg), `a bad offset names the path: "${msg}"`);
    msg = ''; try { strokes(e, { paths: [[[0, 0], [1, 1]]], each: { wobble: 1 } }); } catch (err) { msg = err.message; }
    assert(/each takes offset, rotate, scale, origin, width, opacity, trim, color/.test(msg), `an unknown each key is refused: "${msg}"`);
  },

  async 'strokes: dots are discs and tilted ellipses with the exact area per pixel, from a fraction of a pixel to many'() {
    const e = await engine(64, 64);
    const ell = { c: [32.27, 44.81], rx: 4.5, ry: 2.5, ang: -20 * Math.PI / 180 };
    const rb = await draw(e, { blend: 'additive', dots: [
      { at: [10.3, 10.7], size: 0.4 }, { at: [44.5, 18.5], size: 20 }, [20.25, 30.6],
      { at: ell.c, size: [2 * ell.rx, 2 * ell.ry], angle: -20 } ], width: 1.6 });
    const tiny = boxSum(rb, 8, 8, 12, 12), big = boxSum(rb, 32, 6, 57, 31), pen = boxSum(rb, 18, 28, 23, 33), oval = boxSum(rb, 24, 38, 40, 51);
    assert(Math.abs(tiny / (Math.PI * 0.04) - 1) < 0.01, `0.4 px dot: ${tiny.toFixed(5)} px² of ink (π·0.2² = 0.12566)`);
    assert(Math.abs(big / (Math.PI * 100) - 1) < 0.002, `20 px disc: ${big.toFixed(3)} px² (π·10² = 314.159)`);
    assert(Math.abs(pen / (Math.PI * 0.64) - 1) < 0.005, `a bare [x, y] is a dot the pen's width (1.6 px): ${pen.toFixed(4)} px² (2.0106)`);
    assert(Math.abs(oval / (Math.PI * ell.rx * ell.ry) - 1) < 0.003, `9 × 5 ellipse: ${oval.toFixed(3)} px² (${(Math.PI * ell.rx * ell.ry).toFixed(3)})`);
    let worst = 0;
    for (let y = 38; y <= 51; y++) for (let x = 24; x <= 40; x++) worst = Math.max(worst, Math.abs(v(rb, x, y) - ellipseCover(x, y, ell.c, ell.rx, ell.ry, ell.ang)));
    assert(worst < 2e-3, `every pixel of the tilted ellipse within ${worst.toExponential(2)} of its exact area`);
    // the tilt: −20° raises the right end (y down), so x and y fall together
    let m = 0, mx = 0, my = 0, mxy = 0;
    for (let y = 38; y <= 51; y++) for (let x = 24; x <= 40; x++) { const c = v(rb, x, y); m += c; mx += c * (x + 0.5); my += c * (y + 0.5); mxy += c * (x + 0.5) * (y + 0.5); }
    const cov = mxy / m - (mx / m) * (my / m);
    assert(cov < -0.5 && Math.abs(mx / m - ell.c[0]) < 0.01 && Math.abs(my / m - ell.c[1]) < 0.01, `centre ${f3(mx / m)}, ${f3(my / m)}; xy covariance ${f3(cov)} (< 0: tilted up to the right)`);
    // the dot generator, a live width that grows a dot, a dot's colour and opacity
    const { strokes } = await lib();
    const s = strokes(e, { generate: [{ shape: 'dot', center: [16, 16], size: 4 }], dots: [{ points: [[40, 16], [48, 16]], color: [0, 1, 0], opacity: 0.5 }], width: 4, blend: 'additive' });
    const a = await draw(e, s, { keep: true });
    assert(Math.abs(boxSum(a, 12, 12, 20, 20) / (4 * Math.PI) - 1) < 0.003 && Math.abs(boxSum(a, 36, 12, 52, 20, 1) / (4 * Math.PI) - 1) < 0.003 && boxSum(a, 36, 12, 52, 20, 0) < 1e-3,
      `dot generator ${f3(boxSum(a, 12, 12, 20, 20))} px² (12.566); two green dots at 0.5: ${f3(boxSum(a, 36, 12, 52, 20, 1))} (12.566)`);
    s.set({ each: { width: (i) => 2 + 2 * i } });
    const b = await draw(e, s, { keep: true });
    assert(Math.abs(boxSum(b, 12, 12, 20, 20) / (4 * Math.PI) - 1) < 0.003 && Math.abs(boxSum(b, 36, 12, 52, 20, 1) / (0.5 * Math.PI * (4 + 9)) - 1) < 0.003,
      `the dot generator's own size beats each; the group's dots take each.width 4 and 6: ${f3(boxSum(b, 36, 12, 52, 20, 1))} (${f3(0.5 * Math.PI * 13)})`);
    s.destroy();
  },

  async 'strokes: rays fan from their origin at the asked angles, reach and start; counts over a span; seeded ranges'() {
    const e = await engine(64, 64);
    const { generateStrokes } = await lib();
    const rb = await draw(e, { generate: [{ shape: 'rays', origin: [8, 32.5], angles: [0, [90, 24], [-90, 20, 6]], reach: 50 }], width: 1, cap: 'butt', blend: 'additive' });
    assert(near(rowSum(rb, 32), 50 + 0.5, 0.06), `the 0° ray: x 8..58 on row 32: ${f3(rowSum(rb, 32))} (50, plus the down ray's first half pixel row)`);
    assert(near(colSum(rb, 8) + colSum(rb, 7), 24 + 14 + 1, 0.1), `90° (down) reaches 24, −90° (up) runs 6..20: column ink ${f3(colSum(rb, 8) + colSum(rb, 7))} (39)`);
    const fan = generateStrokes({ shape: 'rays', origin: [0, 0], count: 5, span: [-20, 20], reach: [30, 60], seed: 4 });
    const ang = fan.map((p) => Math.atan2(p.points[1][1], p.points[1][0]) * 180 / Math.PI), len = fan.map((p) => Math.hypot(...p.points[1]));
    assert(ang.every((a, k) => near(a, -20 + 10 * k, 1e-9)) && len.every((l) => l >= 30 && l <= 60) && new Set(len.map((l) => l.toFixed(3))).size === 5, `5 rays over [-20, 20]: ${ang.map((a) => a.toFixed(1))}, reach ${len.map((l) => l.toFixed(1))}`);
    const ring = generateStrokes({ shape: 'rays', count: 4, reach: [10, 20, 30, 40] });
    assert(ring.length === 4 && near(ring[1].points[1][1], 20, 1e-9) && near(ring[3].points[1][1], -40, 1e-9), 'a full circle: 4 rays 90° apart, a reach per ray');
  },

  async 'strokes: staff lines at their spacing in engraving weights, bar lines through each system, butt ends under a round-capped system'() {
    const e = await engine(64, 64);
    const { staffLayout } = await lib();
    // spacing 4 px: lines 0.52 px (0.13 of a space), bars 0.64 (0.16); x 4..60, measures 2 → bars at 4, 32, 60
    const rb = await draw(e, { generate: [{ shape: 'staff', rect: [4, 12.5, 56, 16], measures: 2 }, { shape: 'staff', rect: [4, 36.5, 56, 16], measures: 0 }], cap: 'round' });
    for (const y of [12, 16, 20, 24, 28, 36, 44, 52]) assert(near(v(rb, 18, y), 0.52, 0.01), `staff line on row ${y}: ${f3(v(rb, 18, y))} (0.52)`);
    assert(near(colSum(rb, 18), 10 * 0.52, 0.03), `ten lines' ink in a column: ${f3(colSum(rb, 18))} (5.2)`);
    assert(near(rowSum(rb, 14), 3 * 0.64, 0.02) && near(v(rb, 32, 14), 0.32, 0.01) && v(rb, 2, 14) < 0.002, `three bars cross row 14: ${f3(rowSum(rb, 14))} (1.92)`);
    assert(rowSum(rb, 38) < 0.002, 'measures 0: no bar lines');
    assert(v(rb, 3, 44) < 0.002 && v(rb, 60, 44) < 0.002 && near(v(rb, 4, 44), 0.52, 0.01), `butt ends on staff lines under a round-capped system: ${f3(v(rb, 3, 44))} | ${f3(v(rb, 4, 44))} … ${f3(v(rb, 60, 44))}`);
    const L = staffLayout({ shape: 'staff', rect: [250.5, 55, 177, 106], staves: 6, lines: 5, spacing: 2, rows: 2, gap: 14, measures: 6 });
    assert(near(L.pitch, 19.6, 1e-9) && near(L.systems[1].top, 55 + 106 + 14, 1e-9) && L.systems[0].staffTops.length === 6 && L.systems[0].measures.length === 6,
      `six staves over 106 px: pitch ${L.pitch} (19.6); the second system at ${L.systems[1].top}`);
    let msg = ''; try { staffLayout({ shape: 'staff', rect: [0, 0, 100, 20], staves: 3, spacing: 2 }); } catch (err) { msg = err.message; }
    assert(/overlap/.test(msg), `staves that cannot fit say so: "${msg}"`);
  },

  async 'strokes: notes engrave heads on their steps, stems, beams per beat, flags, rests and ledger lines from a rhythm string'() {
    const e = await engine(64, 64);
    const { generateStrokes, parseMeasure } = await lib();
    const ev = parseMeasure('q. e [e e] qr s@-2 h@2,6 R');
    assert(ev.length === 8 && ev[0].dur === 1.5 && ev[0].dots === 1 && ev[2].group === 1 && ev[3].group === 1 && ev[4].rest && ev[5].steps[0] === -2 && ev[6].steps.length === 2 && ev[7].kind === 'w' && ev[7].rest,
      `parsed: ${ev.map((x) => `${x.kind}${x.rest ? 'r' : ''}${x.dots ? '.' : ''}`).join(' ')}`);
    let msg = ''; try { parseMeasure('q x'); } catch (err) { msg = err.message; }
    assert(/cannot read "x"/.test(msg), `an unknown token is named: "${msg}"`);
    // one staff, spacing 4: steps 0 (bottom line, y 36) … 8 (top line, y 20)
    const spec = { shape: 'notes', rect: [2, 20, 60, 16], measures: 1, music: 'q@4 q@1 e@6 e@7 e@-2 er' };
    const ps = generateStrokes(spec), dots = ps.filter((p) => p.dot), stems = ps.filter((p) => !p.dot && near(p.style.width, 0.48, 1e-9)), beams = ps.filter((p) => !p.dot && near(p.style.width, 2, 1e-9));
    assert(dots.length === 5 + 1 && stems.length === 5 && beams.length === 1, `5 heads and the rest's dot, 5 stems, 1 beam: ${dots.length}, ${stems.length}, ${beams.length}`);
    const heads = dots.filter((p) => near(p.style.width, 5, 1e-9)).map((p) => p.points[0]);
    assert(heads.length === 5 && near(heads[0][1], 28, 1e-9) && near(heads[1][1], 34, 1e-9) && near(heads[4][1], 40, 1e-9), `heads on steps 4, 1, −2: y ${heads.map((h) => h[1]).join(', ')}`);
    assert(heads.every((h, k) => k === 0 || h[0] > heads[k - 1][0]), 'heads run left to right');
    assert(ps.some((p) => !p.dot && near(p.style.width, 0.64, 1e-9) && near(p.points[0][1], 40, 1e-9)), 'a ledger line under the low e (step −2)');
    // the e@-2 is alone in its beat → a flag (a curve off the stem); the e@6 e@7 pair shares a beat → one beam
    assert(ps.some((p) => p.points.length > 4 && near(p.style.width, 0.88, 1e-9)), 'a flag on the lone eighth');
    const rb = await draw(e, { generate: [spec], blend: 'max' });
    const yOf = (st) => 36 - st * 2;
    for (const [hx, st] of heads.map((h, k) => [h[0], [4, 1, 6, 7, -2][k]])) assert(v(rb, Math.floor(hx), Math.floor(yOf(st))) > 0.9, `a head drawn at (${hx.toFixed(1)}, ${yOf(st)})`);
  },

  async 'strokes: gamma srgb lays coverage on as display-space alpha, light pens on dark and dark pens on light'() {
    const e = await engine(64, 64);
    const lin1 = (s) => (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4));
    // a 1 px rule at x = 32.0 covers half of columns 31 and 32
    const rule = { paths: [[[32, 4], [32, 60]]], width: 1, cap: 'butt' };
    const flat = await draw(e, { ...rule, color: [1, 1, 1] }), srgb = await draw(e, { ...rule, color: [1, 1, 1], gamma: 'srgb' });
    assert(near(v(flat, 31, 30), 0.5, 0.002) && near(v(srgb, 31, 30), lin1(0.5), 0.003) && near(v(srgb, 40, 30), 0, 1e-4), `white on black, half covered: linear ${f3(v(flat, 31, 30))}, srgb ${f3(v(srgb, 31, 30))} (${f3(lin1(0.5))}: shows as 128)`);
    const dark = await draw(e, { ...rule, color: [0, 0, 0], gamma: 'srgb' }, { clear: [1, 1, 1, 1] });
    assert(near(v(dark, 31, 30), lin1(0.5), 0.003) && near(v(dark, 40, 30), 1, 1e-4), `black on white, half covered: ${f3(v(dark, 31, 30))} (${f3(lin1(0.5))}: also 128)`);
    const full = await draw(e, { paths: [[[32.5, 4], [32.5, 60]]], width: 1, cap: 'butt', gamma: 'srgb' });
    assert(near(v(full, 32, 30), 1, 0.002), `a fully covered pixel stays 1: ${f3(v(full, 32, 30))}`);
    const half = await draw(e, { paths: [[[32.5, 4], [32.5, 60]]], width: 1, cap: 'butt', gamma: 'srgb', color: [1, 1, 1], opacity: 0.5 });
    assert(near(v(half, 32, 30), lin1(0.5), 0.003), `opacity acts in display space too: ${f3(v(half, 32, 30))}`);
  },

  async 'strokes: text lands its written ink in the measured box within a pixel (architect with serifs, a hand, dynamics, thin and heavy pens, a box by its height)'() {
    const e = await engine(192, 64);
    for (const [label, item, width, box] of [
      ['architect, serifs, 0.8 px', { text: 'IMAGINARY NO. 3', serif: true }, 0.8, [10.3, 8.7, 150.6, 21.2]],
      ['hand, 2.2 px', { text: 'John Cage', style: 'hand', seed: 4 }, 2.2, [20.5, 26.2, 120.3, 52.8]],
      ['dynamics, 1.5 px', { text: 'sfz', style: 'dynamics' }, 1.5, [140.2, 30.4, 180.7, 55.1]],
    ]) {
      const rb = await draw(e, { generate: [{ shape: 'text', ...item, box }], width, blend: 'max' }, { w: 192, h: 64 });
      const ink = inkBox(rb, 0, 0, 192, 64);
      const off = ink.map((q, k) => q - box[k]);
      assert(off.every((d) => Math.abs(d) <= 1), `${label}: ink ${ink.map((q) => q.toFixed(2))} vs box ${box} (off by ${off.map((d) => d.toFixed(2))})`);
    }
    const rb = await draw(e, { generate: [{ shape: 'text', text: 'Fluid', box: [10, 20, 180, 44], boxFit: 'height', align: 'center' }], width: 1.2, blend: 'max' }, { w: 192, h: 64 });
    const ink = inkBox(rb, 0, 0, 192, 64);
    assert(Math.abs(ink[1] - 20) <= 1 && Math.abs(ink[3] - 44) <= 1 && Math.abs((ink[0] + ink[2]) / 2 - 95) <= 1 && ink[2] - ink[0] < 120, `boxFit height: the box's height, the letters' own width, centred: ${ink.map((q) => q.toFixed(2))}`);
  },

  async 'strokes: written text is seeded on the GPU: one seed draws the same pixels twice, another seed another hand'() {
    const e = await engine(160, 48);
    const sys = (seed) => ({ generate: [{ shape: 'text', text: 'Written hand', style: 'hand', size: 18, at: [8, 32], seed }], width: 1.3, tremor: { amp: 0.3, wavelength: 20 }, blend: 'max' });
    const a = await draw(e, sys(5), { w: 160, h: 48 }), b = await draw(e, sys(5), { w: 160, h: 48 }), c = await draw(e, sys(6), { w: 160, h: 48 });
    let same = 0, apart = 0;
    for (let i = 0; i < a.data.length; i += 4) { same = Math.max(same, Math.abs(a.data[i] - b.data[i])); apart = Math.max(apart, Math.abs(a.data[i] - c.data[i])); }
    assert(same === 0 && apart > 0.3 && maxOf(a) > 0.9, `seed 5 twice: max difference ${same}; seed 6: ${f3(apart)}`);
  },

  async 'strokes: a broad nib writes thick or thin by direction; the pen lands and lifts lighter; dots are the pen pressed'() {
    const e = await engine(96, 64);
    // pen 6 px, nib contrast 0.8 with its edge at −30°: a vertical stroke 0.2 + 0.8·sin 120° of the pen, a horizontal one 0.6
    const nib = { size: 40, jitter: 0, pressure: 0, nib: { angle: -30, contrast: 0.8 } };
    const rb = await draw(e, { generate: [{ shape: 'text', text: '|', at: [20, 50], ...nib }, { shape: 'text', text: '-', at: [50, 50], ...nib }], width: 6, cap: 'butt', blend: 'max' }, { w: 96, h: 64 });
    const vert = rowSum(rb, 30) - (() => { let s = 0; for (let x = 40; x < 96; x++) s += v(rb, x, 30); return s; })();
    let horiz = 0; for (let y = 0; y < 64; y++) horiz += v(rb, 56, y);
    assert(near(vert, 6 * (0.2 + 0.8 * Math.sin(2 * Math.PI / 3)), 0.12) && near(horiz, 6 * 0.6, 0.12), `nib: | ${f3(vert)} px (${f3(6 * (0.2 + 0.8 * Math.sin(2 * Math.PI / 3)))}), - ${f3(horiz)} px (3.6)`);
    // pressure 0.3: the stroke lands at 0.7 of the pen and reaches it 1.5 units (6 px at 40 px) in
    const lands = await draw(e, { generate: [{ shape: 'text', text: 'I', at: [30, 54], size: 40, jitter: 0, pressure: 0.3 }], width: 6, cap: 'butt', blend: 'max' }, { w: 96, h: 64 });
    const wAt = (y) => { let s = 0; for (let x = 20; x < 40; x++) s += v(lands, x, y); return s; };
    assert(wAt(15) < 0.85 * wAt(34) && near(wAt(34), 6, 0.1), `lighter where it lands: ${f3(wAt(15))} px at the top, ${f3(wAt(34))} in the middle`);
    const dots = await draw(e, { generate: [{ shape: 'text', text: '.', at: [48, 32], size: 20, jitter: 0 }], width: 4, cap: 'butt', blend: 'max' }, { w: 96, h: 64 });
    let area = 0; for (let i = 0; i < dots.data.length; i += 4) area += dots.data[i];
    assert(near(area, Math.PI * (0.5 * 4 * 1.25) ** 2, 0.4), `a full stop is a round dot 1.25 × the pen even under butt caps: ${f3(area)} px² (${f3(Math.PI * 6.25)})`);
  },

  async 'strokes: clefs open each staff (treble past both ends, bass with its dots on the F line, percussion bars); a document moves written letters one by one'() {
    const e = await engine(96, 96);
    const { strokesSystem } = await lib();
    const { DriverSet } = await import('../../lib/engine/drivers.js');
    // three staves 4 px apart (16 px tall), 30 px between them; the clefs written 0.45 of a space in from x 8
    const rb = await draw(e, { generate: [{ shape: 'staff', rect: [8, 16, 80, 76], staves: 3, spacing: 4, measures: 2, clef: ['treble', 'bass', 'percussion'] }], cap: 'round', blend: 'max' }, { w: 96, h: 96 });
    const region = (x0, y0, x1, y1) => { let s = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += v(rb, x, y); return s; };
    assert(region(9, 6, 21, 13) > 2 && region(9, 33, 21, 40) > 2, `the treble clef reaches above the staff (${f3(region(9, 6, 21, 13))}) and below it (${f3(region(9, 33, 21, 40))})`);
    const fx = 8 + 0.45 * 4 + 6.7 * 1.6;   // the bass clef's dots: 6.7 units across, 1.25 and 3.75 down (1.6 px a unit)
    assert(v(rb, Math.floor(fx), 46 + 2) > 0.3 && v(rb, Math.floor(fx), 46 + 6) > 0.3 && v(rb, Math.floor(fx), 46 + 4) < 0.6, `bass clef dots straddle the F line: ${f3(v(rb, Math.floor(fx), 48))}, ${f3(v(rb, Math.floor(fx), 52))} round ${f3(v(rb, Math.floor(fx), 50))}`);
    assert(v(rb, 9, 76 + 8) > 0.9 && v(rb, 12, 76 + 8) > 0.9 && v(rb, 9, 76 + 1) < 0.55, `percussion: two bars from the second line to the fourth: ${f3(v(rb, 9, 84))}, ${f3(v(rb, 12, 84))}; above them ${f3(v(rb, 9, 77))}`);
    // a written word in a document: each letter moved by a formula of its letter number
    const D = new DriverSet({ seed: 1 });
    const spec = { generate: [{ shape: 'text', text: 'III', size: 20, at: [20, 40], jitter: 0, pressure: 0 }], width: 2, cap: 'butt', blend: 'max', each: { offset: [0, '=letter * 12 * phase'] } };
    const t0 = { frame: 0, time: 0, phase: 0, params: {} }, t1 = { frame: 15, time: 0.5, phase: 0.5, params: {} };
    const sys = strokesSystem({ engine: e, baseWidth: 96, baseHeight: 96, drivers: D }, D.resolve(spec, t0), { name: 'letters', raw: spec, t0 });
    const bottomOf = (r, x) => { let y1 = -1; for (let y = 0; y < 96; y++) if (v(r, x, y) > 0.5) y1 = y; return y1; };
    const xs = sys.strokes.elements.map((el) => Math.floor(el.pivot[0]));
    const still = await drawSys(e, sys, t0, { w: 96, h: 96 }), moved = await drawSys(e, sys, t1, { w: 96, h: 96 });
    const drops = xs.map((x) => bottomOf(moved, x) - bottomOf(still, x));
    assert(xs.length === 3 && drops[0] === 0 && drops[1] === 6 && drops[2] === 12, `letters 0, 1, 2 drop 0, 6, 12 px at phase 0.5: ${drops} (stems at x ${xs})`);
    sys.destroy();
  },

  async 'strokes: a captured hand writes on the GPU: its ink lands in a box within a pixel, or side to side on a baseline (boxFit width), the same pixels for the same seed'() {
    const e = await engine(256, 64);
    const hand = await (await fetch(new URL('../../hands/taste-rings-lower.json', import.meta.url))).text();
    const pen = JSON.parse(hand).pen.px * 1.5;
    const box = [12.4, 6.2, 240.7, 58.6];
    const rb = await draw(e, { generate: [{ shape: 'text', text: 'outer rings differentiate', hand, box, seed: 3 }], width: pen, blend: 'max' }, { w: 256, h: 64 });
    const ink = inkBox(rb, 0, 0, 256, 64), off = ink.map((q, k) => q - box[k]);
    assert(off.every((d) => Math.abs(d) <= 1), `stretch: ink ${ink.map((q) => q.toFixed(2))} vs box ${box} (off ${off.map((d) => d.toFixed(2))})`);
    // side to side on the box, on the baseline at the size: the x-letters' bottoms sit on the baseline
    const wide = await draw(e, { generate: [{ shape: 'text', text: 'one more', hand, box: [20.5, 0, 230.3, 64], boxFit: 'width', at: [0, 44.5], size: 40, seed: 3 }], width: pen, blend: 'max' }, { w: 256, h: 64 });
    const wink = inkBox(wide, 0, 0, 256, 64);
    // (the letters' ink, not their centre lines, ends on the baseline as captured: a wider pen reaches a little below it)
    assert(Math.abs(wink[0] - 20.5) <= 1 && Math.abs(wink[2] - 230.3) <= 1 && Math.abs(wink[3] - 44.5) <= pen / 2 + 1, `boxFit width: ink ${wink.map((q) => q.toFixed(2))} (x 20.5..230.3, bottom on 44.5 ± half the pen ${f3(pen)} + 1)`);
    const again = await draw(e, { generate: [{ shape: 'text', text: 'outer rings differentiate', hand, box, seed: 3 }], width: pen, blend: 'max' }, { w: 256, h: 64 });
    let same = 0; for (let i = 0; i < rb.data.length; i += 4) same = Math.max(same, Math.abs(rb.data[i] - again.data[i]));
    assert(same === 0 && maxOf(rb) > 0.9, `seeded: max difference ${same}`);
  },

  async 'strokes: a pen in motion on the GPU: seeded strokes, another seed another hand, and dots that spread apart where the pen moves fast'() {
    const e = await engine(160, 64);
    const sys = (seed) => ({ generate: [{ shape: 'text', text: 'Moving hand', style: 'hand', size: 22, at: [8, 44], seed, movement: true }], width: 1.6, blend: 'max' });
    const a = await draw(e, sys(5), { w: 160, h: 64 }), b = await draw(e, sys(5), { w: 160, h: 64 }), c = await draw(e, sys(6), { w: 160, h: 64 });
    let same = 0, apart = 0;
    for (let i = 0; i < a.data.length; i += 4) { same = Math.max(same, Math.abs(a.data[i] - b.data[i])); apart = Math.max(apart, Math.abs(a.data[i] - c.data[i])); }
    assert(same === 0 && apart > 0.3 && maxOf(a) > 0.9, `seed 5 twice: max difference ${same}; seed 6: ${f3(apart)}`);
    // one straight stroke as equal-time marks: crowded where it starts and stops, spread in the middle
    // a dash 3 units long at 200 px: 60 px, its line 4.4 units over the baseline (y 120 − 88 = 32)
    const dots = await draw(e, { generate: [{ shape: 'text', text: '-', size: 200, at: [10, 120], jitter: 0, pressure: 0, movement: { dots: 10, place: 0 } }], width: 2, blend: 'max' }, { w: 160, h: 64 });
    const row = []; for (let x = 0; x < 160; x++) { let m = 0; for (let y = 0; y < 64; y++) m = Math.max(m, v(dots, x, y)); row.push(m); }
    const marks = []; for (let x = 1; x < 159; x++) if (row[x] > 0.5 && row[x] >= row[x - 1] && row[x] > row[x + 1]) marks.push(x);
    const gaps = marks.slice(1).map((x, i) => x - marks[i]);
    // (marks closer than the pen at the very ends run together: those gaps do not show)
    const mid = gaps.slice(1, -1);
    assert(marks.length >= 6 && Math.max(...mid) >= 2.5 * Math.min(gaps[0], gaps[gaps.length - 1]), `marks at ${marks} (gaps ${gaps}): wider apart mid-stroke`);
  },

  async 'paper: bare paper equals tone within 1e-3 when fibre and vignette are 0; the default sheet has texture round that tone'() {
    const e = await engine(64, 64);
    const tone = lin('#efe6d2');
    const flat = await paperRun(e, null, { tone: '#efe6d2', fibre: 0, vignette: 0 });
    let worst = 0;
    for (let i = 0; i < flat.data.length; i += 4) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(flat.data[i + c] - tone[c]));
    assert(worst < 1e-3, `bare paper vs tone: worst channel error ${worst.toExponential(2)}`);
    const sheet = await paperRun(e, null, { tone: '#efe6d2', vignette: 0 });
    let m = 0, m2 = 0; const n = 64 * 64;
    for (let i = 0; i < sheet.data.length; i += 4) { const l = lum([sheet.data[i], sheet.data[i + 1], sheet.data[i + 2]]); m += l; m2 += l * l; }
    m /= n; const sd = Math.sqrt(Math.max(0, m2 / n - m * m));
    assert(Math.abs(m / lum(tone) - 1) < 0.04 && sd / m > 0.004 && sd / m < 0.08, `default sheet: mean ${f3(m / lum(tone))}× tone, texture ${f3(sd / m)} (relative sd)`);
  },

  async 'paper: one layer of ink is the ink colour; crossings darken by Beer–Lambert; white ink covers black paper'() {
    const e = await engine(64, 64);
    const tone = lin('#efe6d2'), ink = lin('#3a2a1c');
    const flat = { tone: '#efe6d2', ink: '#3a2a1c', fibre: 0, vignette: 0 };
    const cross = [{ paths: [[[4, 32], [60, 32]]], width: 16, cap: 'butt', blend: 'additive' }, { paths: [[[32, 4], [32, 60]]], width: 16, cap: 'butt', blend: 'additive' }];
    const rb = await paperRun(e, cross, flat);
    const one = texel(rb, 10, 32), two = texel(rb, 32, 32);
    for (let c = 0; c < 3; c++) {
      assert(Math.abs(one[c] - ink[c]) < 2e-3, `one layer, channel ${c}: ${f3(one[c])} (ink ${f3(ink[c])})`);
      const want = tone[c] * (ink[c] / tone[c]) ** 2;
      assert(Math.abs(two[c] - want) < 2e-3, `crossing, channel ${c}: ${f3(two[c])} (tone × (ink/tone)² = ${f3(want)})`);
    }
    const dense = await paperRun(e, cross, { ...flat, density: 0.5 });
    assert(Math.abs(texel(dense, 32, 32)[0] - ink[0]) < 2e-3, `density 0.5: two layers make one ink layer (${f3(texel(dense, 32, 32)[0])})`);
    const noir = await paperRun(e, { paths: [[[4, 32], [60, 32]]], width: 16, cap: 'butt' }, { tone: '#111111', ink: '#eeeeee', fibre: 0, vignette: 0 });
    const black = lin('#111111'), white = lin('#eeeeee');
    assert(Math.abs(texel(noir, 30, 32)[0] - white[0]) < 2e-3 && Math.abs(texel(noir, 30, 5)[0] - black[0]) < 1e-3, `white ink on black paper: ink ${f3(texel(noir, 30, 32)[0])} (${f3(white[0])}), paper ${f3(texel(noir, 30, 5)[0])} (${f3(black[0])})`);
  },

  async 'paper: line width after bleed grows monotonically with bleed'() {
    const e = await engine(64, 64);
    const ink = lin('#1b1712')[0];
    const widths = [];
    for (const bleed of [0, 0.5, 1, 2, 3, 4]) {
      const rb = await paperRun(e, { paths: [[[32, 2], [32, 62]]], width: 2, cap: 'butt' }, { fibre: 0, vignette: 0, bleed });
      let wsum = 0;
      for (const y of [20, 32, 44]) for (let x = 0; x < 64; x++) wsum += inkAt(rb, x, y, ink);
      widths.push(wsum / 3);
    }
    console.warn(`[paper] ink width of a 2 px line at bleed 0, 0.5, 1, 2, 3, 4: ${widths.map((w) => w.toFixed(2)).join(' | ')} px`);
    assert(Math.abs(widths[0] - 2) < 0.01, `bleed 0 leaves the 2 px line as drawn: ${f3(widths[0])} px of ink`);
    for (let k = 1; k < widths.length; k++) assert(widths[k] > widths[k - 1] + 0.1, `ink width (px of full ink) at bleed 0, 0.5, 1, 2, 3, 4: ${widths.map(f3).join(', ')} — must grow`);
  },

  async 'paper: same seed gives identical pixels, another seed another sheet; still from frame to frame unless it boils'() {
    const e = await engine(64, 64);
    const ink = { paths: [[[8, 12], [56, 50]], [[10, 50], [54, 14]]], width: 2 };
    const p = { fibre: 0.8, bleed: 1.5, age: 0.6, noise: 0.03, dry: 0.3, seed: 3 };
    const a = await paperRun(e, ink, p), b = await paperRun(e, ink, p), c = await paperRun(e, ink, { ...p, seed: 4 });
    let same = 0, diff = 0;
    for (let i = 0; i < a.data.length; i++) { same = Math.max(same, Math.abs(a.data[i] - b.data[i])); diff = Math.max(diff, Math.abs(a.data[i] - c.data[i])); }
    assert(same === 0, `same seed: max difference ${same} (0)`);
    assert(diff > 0.01, `seed 3 vs 4: max difference ${f3(diff)} (a different sheet)`);
    const later = await paperRun(e, ink, p, { frame: 9 });
    let still = 0; for (let i = 0; i < a.data.length; i++) still = Math.max(still, Math.abs(a.data[i] - later.data[i]));
    assert(still === 0, `frame 0 vs 9: max difference ${still} (paper doesn't boil)`);
    const b0 = await paperRun(e, ink, { ...p, boil: 6 }), b9 = await paperRun(e, ink, { ...p, boil: 6 }, { frame: 9 });
    let boiled = 0; for (let i = 0; i < b0.data.length; i++) boiled = Math.max(boiled, Math.abs(b0.data[i] - b9.data[i]));
    assert(boiled > 0.01, `boil 6: frame 9 is a new sheet (max difference ${f3(boiled)})`);
  },

  async 'paper: skew rotates a straight line by the asked angle (drawing and sheet together)'() {
    const e = await engine(128, 128);
    for (const skew of [3, -2]) {
      const rb = await paperRun(e, { paths: [[[4, 64], [124, 64]]], width: 2, cap: 'butt' }, { fibre: 0, vignette: 0, skew }, { w: 128, h: 128 });
      const tone = lum(lin('#efe6d2'));
      const xs = [], ys = [];
      for (let x = 24; x < 104; x++) { let m = 0, my = 0; for (let y = 0; y < 128; y++) { const d = tone - lum(texel(rb, x, y)); if (d > 0.02) { m += d; my += d * (y + 0.5); } } if (m > 0) { xs.push(x + 0.5); ys.push(my / m); } }
      const n = xs.length, mx = xs.reduce((s, x) => s + x, 0) / n, my = ys.reduce((s, y) => s + y, 0) / n;
      let sxy = 0, sxx = 0; for (let k = 0; k < n; k++) { sxy += (xs[k] - mx) * (ys[k] - my); sxx += (xs[k] - mx) ** 2; }
      const deg = Math.atan(sxy / sxx) * 180 / Math.PI;
      console.warn(`[paper] skew ${skew}°: the drawn line measures ${deg.toFixed(3)}°`);
      assert(n > 70 && Math.abs(deg - skew) < 0.1, `skew ${skew}°: the line measures ${deg.toFixed(3)}° (clockwise positive) over ${n} columns`);
    }
  },

  async 'paper: a dry pen breaks thin ink on the tooth and leaves full strokes whole'() {
    const e = await engine(64, 64);
    const ink = lin('#1b1712')[0];
    const run = (dry) => paperRun(e, [{ paths: [[[4, 20.5], [60, 20.5]]], width: 1, opacity: 0.6 }, { paths: [[[4, 44], [60, 44]]], width: 10, cap: 'butt' }], { fibre: 0, vignette: 0, dry });
    const wet = await run(0), dry = await run(0.75);
    let broken = 0, n = 0, solid = 0;
    for (let x = 8; x < 56; x++) {
      n++; if (inkAt(dry, x, 20, ink) < 0.5 * inkAt(wet, x, 20, ink)) broken++;
      if (Math.abs(inkAt(dry, x, 44, ink) - 1) < 0.01) solid++;
    }
    assert(broken > n * 0.15 && broken < n * 0.95, `thin line: ${broken} of ${n} pixels lost most of their ink (skips, not erased)`);
    assert(solid === n, `the wide stroke's middle stays full ink: ${solid} of ${n}`);
  },

  async 'paper: bleed per ink spreads each ink as far as its own bleed; an ink at 0 stays as drawn'() {
    const e = await engine(96, 64);
    const ink = lin('#1b1712')[0];
    const same = ['#1b1712', '#1b1712', '#1b1712'];
    const bands = [[16, [1, 0, 0]], [48, [0, 1, 0]], [80, [0, 0, 1]]].map(([x, color]) => ({ paths: [[[x, 2], [x, 62]]], width: 4, cap: 'butt', color }));
    const rb = await paperRun(e, bands, { fibre: 0, vignette: 0, inks: same, bleed: [0, 2, 5] }, { w: 96, h: 64 });
    const width = (x0) => { let s = 0; for (const y of [20, 32, 44]) for (let x = x0; x < x0 + 32; x++) s += inkAt(rb, x, y, ink); return s / 3; };
    const w = [0, 32, 64].map(width);
    console.warn(`[paper] ink width of three 4 px lines at bleed [0, 2, 5]: ${w.map((x) => x.toFixed(2)).join(' | ')} px`);
    assert(Math.abs(w[0] - 4) < 0.05, `the ink at bleed 0 keeps its 4 px: ${f3(w[0])}`);
    assert(w[1] > w[0] + 0.5 && w[2] > w[1] + 0.5, `ink width at bleed 0, 2, 5: ${w.map(f3).join(', ')} — each ink its own reach`);
  },

  async 'paper: run drifts wet ink downstream along runDir, each ink by its own length; carry 0 moves nothing'() {
    const e = await engine(64, 64);
    const ink = lin('#1b1712')[0];
    const band = { paths: [[[4, 24], [60, 24]]], width: 8, cap: 'butt' };
    const flat = { fibre: 0, vignette: 0 };
    const at = (rb, y, x0 = 16, n = 32) => { let s = 0; for (let x = x0; x < x0 + n; x++) s += inkAt(rb, x, y, ink); return s / n; };
    const down = await paperRun(e, band, { ...flat, run: 6 });
    const up = await paperRun(e, band, { ...flat, run: 6, runDir: [0, -1] });
    const still = await paperRun(e, band, flat);
    const dry = await paperRun(e, band, { ...flat, run: 6, carry: 0 });
    console.warn(`[paper] run 6, 4 px below / above an 8 px band: down ${f3(at(down, 32))} / ${f3(at(down, 15))}, up ${f3(at(up, 32))} / ${f3(at(up, 15))}`);
    assert(at(down, 32) > 0.3 && at(down, 15) < 0.02, `run down: below ${f3(at(down, 32))}, above ${f3(at(down, 15))}`);
    assert(at(up, 15) > 0.3 && at(up, 32) < 0.02, `run up: above ${f3(at(up, 15))}, below ${f3(at(up, 32))}`);
    assert(at(down, 40) < at(down, 32) && at(down, 40) > 0.01, `the tail fades with distance: ${f3(at(down, 32))} at 4 px, ${f3(at(down, 40))} at 12 px`);
    assert(at(still, 32) < 0.02 && at(dry, 32) < 0.02, `no run, or carry 0: nothing below (${f3(at(still, 32))}, ${f3(at(dry, 32))})`);
    const two = [{ paths: [[[8, 16], [24, 16]]], width: 8, cap: 'butt', color: [1, 0, 0] }, { paths: [[[40, 16], [56, 16]]], width: 8, cap: 'butt', color: [0, 1, 0] }];
    const per = await paperRun(e, two, { ...flat, inks: ['#1b1712', '#1b1712', '#1b1712'], run: [0, 8, 0] });
    assert(at(per, 24, 10, 12) < 0.02 && at(per, 24, 42, 12) > 0.25, `run [0, 8, 0], 4 px below: the first ink ${f3(at(per, 24, 10, 12))}, the second ${f3(at(per, 24, 42, 12))}`);
  },

  async 'paper: front 1 carries the dye away as a band, spread fans a run out, density is per ink'() {
    const e = await engine(64, 96);
    const ink = lin('#1b1712')[0];
    const flat = { fibre: 0, vignette: 0 };
    const opts = { w: 64, h: 96 };
    const at = (rb, y, x0, n) => { let s = 0; for (let x = x0; x < x0 + n; x++) s += inkAt(rb, x, y, ink); return s / n; };
    const band = { paths: [[[4, 12], [60, 12]]], width: 8, cap: 'butt' };
    const tail = await paperRun(e, band, { ...flat, run: 30, front: 0 }, opts), pool = await paperRun(e, band, { ...flat, run: 30, front: 1 }, opts);
    console.warn(`[paper] run 30 from a band at y 8–16: tail ${f3(at(tail, 22, 16, 32))} at y 22, ${f3(at(tail, 46, 16, 32))} at y 46; front 1: ${f3(at(pool, 22, 16, 32))}, ${f3(at(pool, 46, 16, 32))}`);
    assert(at(tail, 22, 16, 32) > at(tail, 46, 16, 32), `front 0: the tail fades from its source (${f3(at(tail, 22, 16, 32))} near, ${f3(at(tail, 46, 16, 32))} far)`);
    assert(at(pool, 46, 16, 32) > 2 * at(pool, 22, 16, 32), `front 1: the dye pools a run's length away (${f3(at(pool, 22, 16, 32))} near, ${f3(at(pool, 46, 16, 32))} far)`);
    const dot = { paths: [[[28, 8], [36, 8]]], width: 8, cap: 'butt' };
    const straight = await paperRun(e, dot, { ...flat, run: 40 }, opts), fan = await paperRun(e, dot, { ...flat, run: 40, spread: 0.5 }, opts);
    const side = (rb) => at(rb, 40, 12, 10) + at(rb, 40, 42, 10);
    assert(side(straight) < 0.005 && side(fan) > 0.02, `30 px below an 8 px dot, 6–16 px to either side: straight ${f3(side(straight))}, spread 0.5 ${f3(side(fan))}`);
    const two = [{ paths: [[[8, 40], [24, 40]]], width: 8, cap: 'butt', color: [1, 0, 0] }, { paths: [[[40, 40], [56, 40]]], width: 8, cap: 'butt', color: [0, 1, 0] }];
    const dense = await paperRun(e, two, { ...flat, inks: ['#1b1712', '#1b1712', '#1b1712'], density: [1, 2, 1] }, opts);
    assert(Math.abs(at(dense, 40, 12, 8) - 1) < 0.01 && Math.abs(at(dense, 40, 44, 8) - 2) < 0.02, `density [1, 2, 1]: ${f3(at(dense, 40, 12, 8))} and ${f3(at(dense, 40, 44, 8))} layers of ink`);
  },
};
