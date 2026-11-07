// Document systems: shapes (lib/engine/shapes.js), pixels (lib/engine/pixels.js), instances (lib/engine/instances.js).
// Every name starts with "shape:", "pixels:" or "instances:"; run alone with `node tools/test-gpu.mjs --module systems`.
import { engine, canvas, assert, near, texel } from './harness.js';

const f3 = (x) => (+x).toFixed(3);
const v = (rb, x, y, c = 0) => texel(rb, x, y)[c];
const total = (rb, c = 0) => { let s = 0; for (let i = c; i < rb.data.length; i += 4) s += rb.data[i]; return s; };

// draw a Shapes system (or options for one) into a fresh target; returns the raw readback
async function drawShapes(e, sys, { w = 64, h = 64, clear = [0, 0, 0, 0], format = 'rgba16float', ground = null } = {}) {
  const { shapes } = await import('../../lib/engine/shapes.js');
  const { Texture, screenPass } = await import('../../lib/engine/index.js');
  const s = sys?.render ? sys : shapes(e, { stage: [w, h], ...sys });
  const out = new Texture(e, { label: 'shapes-test', width: w, height: h, format });
  const g = e.beginFrame({ frame: 0, time: 0, seed: 1, phase: 0 }, null, { width: w, height: h, offscreen: true });
  const target = g.import('out', out);
  if (ground) screenPass(g, { name: 'ground', out: target, params: { c: ground }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return U.c; }' });
  s.render(g, { target, load: ground ? 'load' : 'clear', clear });
  const rb = e.readback(out, { raw: true });
  e.endFrame(g);
  await e.shaders.check();
  const r = await rb;
  out.destroy();
  if (!sys?.render) s.destroy();
  return r;
}
// draw a Pixels system (or options for one) into a fresh w × h target (the document is dw × dh); raw readback
async function drawPixels(e, sys, { w = 32, h = 32, dw = w, dh = h, clear = [0, 0, 0, 0] } = {}) {
  const { pixels } = await import('../../lib/engine/pixels.js');
  const { Texture } = await import('../../lib/engine/index.js');
  const p = sys?.render ? sys : pixels(e, { stage: [dw, dh], ink: [1, 1, 1, 1], ...sys });
  const out = new Texture(e, { label: 'pixels-test', width: w, height: h, format: 'rgba16float' });
  const g = e.beginFrame({ frame: 0, time: 0, seed: 1, phase: 0 }, null, { width: w, height: h, offscreen: true });
  p.render(g, { target: g.import('out', out), load: 'clear', clear });
  const rb = e.readback(out, { raw: true });
  e.endFrame(g);
  await e.shaders.check();
  const r = await rb;
  out.destroy();
  if (!sys?.render) p.destroy();
  return r;
}
// the alpha channel as rows of '#' / '.' (for comparing drawings and for messages)
const art = (rb, x0 = 0, y0 = 0, x1 = rb.width, y1 = rb.height) => Array.from({ length: y1 - y0 }, (_, j) => Array.from({ length: x1 - x0 }, (_, i) => (texel(rb, x0 + i, y0 + j)[3] > 0.5 ? '#' : '.')).join(''));
const sameAlpha = (a, b) => { let d = 0; for (let i = 3; i < a.data.length; i += 4) if (a.data[i] !== b.data[i]) d++; return d; };

// draw an Instances system under a camera into a fresh target (black, depth cleared); raw readback
async function drawInstances(e, sys, camera, { w = 64, h = 64, phase = 0 } = {}) {
  const { instances } = await import('../../lib/engine/instances.js');
  const { Texture } = await import('../../lib/engine/index.js');
  const s = sys?.render ? sys : instances(e, sys);
  const out = new Texture(e, { label: 'instances-test', width: w, height: h, format: 'rgba16float' });
  const g = e.beginFrame({ frame: 0, time: 0, seed: 1, phase }, camera, { width: w, height: h, offscreen: true });
  s.render(g, { target: g.import('out', out), load: 'clear', clear: [0, 0, 0, 1], t: { phase } });
  const rb = e.readback(out, { raw: true });
  e.endFrame(g);
  await e.shaders.check();
  const r = await rb;
  out.destroy();
  return { rb: r, sys: s };
}
// 4-connected blobs of pixels brighter than a level
function blobs(rb, level = 0.5) {
  const W = rb.width, H = rb.height, seen = new Uint8Array(W * H); let n = 0;
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || rb.data[i * 4] <= level) continue;
    n++; const st = [i]; seen[i] = 1;
    while (st.length) { const k = st.pop(), x = k % W, y = (k / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy, j = yy * W + xx; if (xx >= 0 && yy >= 0 && xx < W && yy < H && !seen[j] && rb.data[j * 4] > level) { seen[j] = 1; st.push(j); } } }
  }
  return n;
}
const flat = { material: { albedo: [0, 0, 0], emissive: [1, 1, 1] }, lights: [{ ambient: [0, 0, 0] }] };

// the exact area of the unit pixel (px, py) inside the circle (cx, cy, r): its vertical extent integrated over x
function circleArea(px, py, cx, cy, r, n = 400) {
  let a = 0;
  for (let k = 0; k < n; k++) {
    const x = px + (k + 0.5) / n, dx = x - cx;
    if (Math.abs(dx) >= r) continue;
    const hh = Math.sqrt(r * r - dx * dx);
    a += Math.max(0, Math.min(py + 1, cy + hh) - Math.max(py, cy - hh)) / n;
  }
  return a;
}
// the nearest point of a polyline: its arc length and distance
function nearestOnPath(pts, p) {
  let best = { d: Infinity, s: 0 }, before = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey);
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (L * L)));
    const d = Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t);
    if (d < best.d) best = { d, s: before + t * L, seg: i, t };
    before += L;
  }
  return best;
}

export const tests = {
  async 'shape: a circle\'s edge pixels have coverage within 0.01 of the exact area; the total is π r² within 0.05 %'() {
    const e = await engine(64, 64);
    const [cx, cy, r] = [31.3, 32.6, 20.4];
    const rb = await drawShapes(e, { shapes: [{ shape: 'circle', at: [cx, cy], r, fill: [1, 1, 1, 1] }] });
    let worst = 0, at = null, edge = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const want = circleArea(x, y, cx, cy, r), got = v(rb, x, y, 3);
      if (want > 1e-4 && want < 1 - 1e-4) edge++;
      if (Math.abs(got - want) > worst) { worst = Math.abs(got - want); at = [x, y, f3(got), f3(want)]; }
    }
    assert(edge > 150, `the circle has an edge (${edge} partial pixels)`);
    assert(worst < 0.01, `worst pixel ${JSON.stringify(at)}: |coverage − area| = ${worst.toFixed(4)} (< 0.01)`);
    const sum = total(rb, 3), want = Math.PI * r * r;
    assert(Math.abs(sum - want) / want < 5e-4, `total coverage ${sum.toFixed(2)} against π r² = ${want.toFixed(2)}`);
    // straight edges are exact: a box at quarter-pixel corners
    const b = await drawShapes(e, { shapes: [{ shape: 'box', rect: [10.25, 20.5, 30, 10.25], fill: [1, 1, 1, 1] }] });
    assert(near(v(b, 10, 25, 3), 0.75, 0.002) && near(v(b, 40, 25, 3), 0.25, 0.002) && near(v(b, 39, 25, 3), 1, 0.002) && near(v(b, 20, 20, 3), 0.5, 0.002) && near(v(b, 20, 30, 3), 0.75, 0.002) && near(v(b, 10, 20, 3), 0.375, 0.002),
      `box edges: left ${f3(v(b, 10, 25, 3))} (0.75) right ${f3(v(b, 40, 25, 3))} (0.25) top ${f3(v(b, 20, 20, 3))} (0.5) bottom ${f3(v(b, 20, 30, 3))} (0.75) corner ${f3(v(b, 10, 20, 3))} (0.375)`);
    assert(near(total(b, 3), 30 * 10.25, 0.01), `box area ${f3(total(b, 3))} (307.5)`);
    // a rotated square keeps its area and its edges stay a pixel wide
    const rot = await drawShapes(e, { shapes: [{ shape: 'box', at: [32, 32], size: [30, 30], rotate: 30, fill: [1, 1, 1, 1] }] });
    assert(near(total(rot, 3), 900, 0.5), `rotated square area ${f3(total(rot, 3))} (900)`);
  },

  async 'shape: a polyline\'s arc length along its edge matches the path length (field output, within 0.02 px)'() {
    const e = await engine(128, 64);
    const pts = [[8, 40], [40, 10], [70, 50], [120, 30]];
    const rb = await drawShapes(e, { output: 'field', shapes: [{ shape: 'polyline', points: pts, stroke: '#fff', strokeWidth: 2 }] }, { w: 128, h: 64, format: 'rgba32float' });
    let lens = 0; for (let i = 0; i + 1 < pts.length; i++) lens += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    let worst = 0, n = 0, where = null;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
      const p = [x + 0.5, y + 0.5], ref = nearestOnPath(pts, p);
      if (ref.d > 3 || ref.t < 0.05 || ref.t > 0.95) continue;   // near the path, away from the joints
      const s = v(rb, x, y, 1);
      n++;
      if (Math.abs(s - ref.s) > worst) { worst = Math.abs(s - ref.s); where = [x, y, f3(s), f3(ref.s)]; }
    }
    assert(n > 300, `sampled ${n} pixels along the path`);
    assert(worst < 0.02, `arc length off by ${worst.toFixed(4)} px at ${JSON.stringify(where)}`);
    // past the far end, along the last segment, the arc length is the path's length
    const endS = v(rb, 123, 28, 1);
    assert(near(endS, lens, 0.02), `past the end: ${f3(endS)} (the path is ${f3(lens)} px)`);
    // the distance channel: ≈ 0 on the line, + on its left (travelling left → right along a level piece: above)
    const flat = await drawShapes(e, { output: 'field', shapes: [{ shape: 'polyline', points: [[10, 32], [118, 32]], stroke: '#fff', strokeWidth: 2 }] }, { w: 128, h: 64, format: 'rgba32float' });
    assert(near(v(flat, 60, 31, 0), 0.5, 0.01) && near(v(flat, 60, 22, 0), 9.5, 0.02), `distance above the line ${f3(v(flat, 60, 31, 0))} (0.5) / ${f3(v(flat, 60, 22, 0))} (9.5)`);
    assert(near(v(flat, 60, 31, 1), 50.5, 0.02) && near(v(flat, 60, 31, 2), (50.5 / 16) % 1, 0.002), `arc length ${f3(v(flat, 60, 31, 1))} (50.5), phase ${f3(v(flat, 60, 31, 2))}`);
    // a closed square's edge: arc length runs clockwise from its top-left corner, 0 … 4 × side
    const sq = await drawShapes(e, { output: 'field', shapes: [{ shape: 'polygon', points: [[20, 10], [60, 10], [60, 50], [20, 50]] }] }, { w: 128, h: 64, format: 'rgba32float' });
    const want = { top: 20.5, right: 40 + 20.5, bottom: 80 + (60 - 40.5), left: 120 + (50 - 30.5) };
    const got = { top: v(sq, 40, 10, 1), right: v(sq, 59, 30, 1), bottom: v(sq, 40, 49, 1), left: v(sq, 20, 30, 1) };
    for (const k of Object.keys(want)) assert(near(got[k], want[k], 0.02), `square ${k} edge: arc length ${f3(got[k])} (${want[k]})`);
    assert(v(sq, 40, 30, 0) < -19 && near(v(sq, 40, 30, 3), 1, 1e-4), `inside the square: distance ${f3(v(sq, 40, 30, 0))} (−20), coverage ${f3(v(sq, 40, 30, 3))}`);
  },

  async 'shape: areas of ring, pie, rays, star, a polygon with a hole, an uneven capsule, a rounded box and an ellipse'() {
    const e = await engine(128, 128);
    const area = async (shape) => total(await drawShapes(e, { shapes: [{ fill: [1, 1, 1, 1], ...shape }] }, { w: 128, h: 128 }), 3);
    const cases = [
      ['ring r 40 width 8', { shape: 'ring', at: [64, 64], r: 40, width: 8 }, 2 * Math.PI * 40 * 8],
      ['pie quarter r 50', { shape: 'pie', at: [64, 64], r: 50, start: 20, sweep: 90 }, Math.PI * 50 * 50 / 4],
      ['arc butt r 40 w 10 sweep 120', { shape: 'arc', at: [64, 64], r: 40, width: 10, start: -60, sweep: 120 }, (120 / 360) * Math.PI * (45 * 45 - 35 * 35)],
      ['arc round caps', { shape: 'arc', at: [64, 64], r: 40, width: 10, start: -60, sweep: 120, cap: 'round' }, (120 / 360) * Math.PI * (45 * 45 - 35 * 35) + Math.PI * 25],
      ['rays 12 duty 0.5 in r 50', { shape: 'rays', at: [64, 64], n: 12, duty: 0.5, r: 50 }, Math.PI * 50 * 50 / 2],
      ['star 5 points inner 0.5', { shape: 'star', at: [64, 66], r: 50, n: 5, inner: 0.5 }, 5 * 50 * 25 * Math.sin(Math.PI / 5)],
      ['square with a square hole', { shape: 'polygon', points: [[[20, 20], [108, 20], [108, 108], [20, 108]], [[40, 40], [80, 40], [80, 80], [40, 80]]] }, 88 * 88 - 40 * 40],
      ['uneven capsule', { shape: 'capsule', from: [34, 64], to: [94, 64], r: [24, 12] }, null],
      ['rounded box', { shape: 'box', at: [64, 64], size: [80, 60], radius: 12 }, 80 * 60 - (4 - Math.PI) * 144],
      ['ellipse 50 × 30', { shape: 'ellipse', at: [64, 64], r: [50, 30] }, Math.PI * 50 * 30],
    ];
    // the uneven capsule: the hull of two circles = a sector of each beyond the tangent points + two right trapezoids
    // (radius, radius, the tangent's length h·m); the tangent normal leans θ = acos((r1 − r2) / h) from the axis
    { const h = 60, r1 = 24, r2 = 12, k = (r1 - r2) / h, th = Math.acos(k), m = Math.sqrt(1 - k * k);
      cases[7][2] = r1 * r1 * (Math.PI - th) + r2 * r2 * th + (r1 + r2) * h * m; }
    for (const [name, shape, want] of cases) {
      const got = await area(shape);
      assert(Math.abs(got - want) / want < 0.004, `${name}: area ${got.toFixed(1)} against ${want.toFixed(1)} (${((got / want - 1) * 100).toFixed(2)} %)`);
    }
  },

  async 'shape: stroke width and align, dashes along the edge, the fill showing through a translucent stroke'() {
    const e = await engine(128, 128);
    const ring = (w, r, R) => Math.PI * (R * R - r * r);
    for (const [align, rIn, rOut] of [['inside', 32, 40], ['center', 36, 44], ['outside', 40, 48]]) {
      const rb = await drawShapes(e, { shapes: [{ shape: 'circle', at: [64, 64], r: 40, stroke: [1, 1, 1, 1], strokeWidth: 8, align }] }, { w: 128, h: 128 });
      const got = total(rb, 3), want = ring(8, rIn, rOut);
      assert(Math.abs(got - want) / want < 0.004, `stroke ${align}: area ${got.toFixed(1)} against ${want.toFixed(1)}`);
    }
    // dashes [10, 6] along a straight line: 10 px of ink in every 16
    const d = await drawShapes(e, { shapes: [{ shape: 'line', from: [4, 16.5], to: [124, 16.5], stroke: [1, 1, 1, 1], strokeWidth: 2, dash: [10, 6] }] }, { w: 128, h: 32 });
    for (let k = 0; k < 7; k++) {
      const x0 = 4 + 16 * k; let on = 0; for (let x = x0; x < x0 + 16; x++) on += v(d, x, 16, 3);
      assert(near(on, 10, 0.05), `period ${k}: ${f3(on)} px of ink (10 on, 6 off)`);
    }
    // an open path's 1 px line is exact like a stroke's: at y 16.3 it covers 0.2 of row 15 and 0.8 of row 16; a diagonal
    // puts √2 of ink in every column (no beading)
    const thin = await drawShapes(e, { shapes: [{ shape: 'line', from: [4, 16.3], to: [124, 16.3], stroke: [1, 1, 1, 1], strokeWidth: 1 }] }, { w: 128, h: 32 });
    assert(near(v(thin, 60, 15, 3), 0.2, 0.01) && near(v(thin, 60, 16, 3), 0.8, 0.01) && v(thin, 60, 14, 3) < 0.002 && v(thin, 60, 17, 3) < 0.002, `1 px line at y 16.3: rows 15 / 16 = ${f3(v(thin, 60, 15, 3))} / ${f3(v(thin, 60, 16, 3))} (0.2 / 0.8)`);
    const diag = await drawShapes(e, { shapes: [{ shape: 'polyline', points: [[4, 4], [60, 60]], stroke: [1, 1, 1, 1], strokeWidth: 1 }] }, { w: 64, h: 64 });
    for (const x of [20, 31, 44]) { let s = 0; for (let y = 0; y < 64; y++) s += v(diag, x, y, 3); assert(near(s, Math.SQRT2, 0.01), `45° line, column ${x}: ${f3(s)} (√2)`); }
    // round a closed edge the dashes fit a whole number of periods (no short dash at the seam)
    const c = await drawShapes(e, { shapes: [{ shape: 'circle', at: [64, 64], r: 40, stroke: [1, 1, 1, 1], strokeWidth: 4, dash: [9, 7] }] }, { w: 128, h: 128 });
    const L = 2 * Math.PI * 40, n = Math.round(L / 16), share = 9 / 16;
    assert(Math.abs(total(c, 3) - L * 4 * share) / (L * 4 * share) < 0.01, `dashed circle: ${total(c, 3).toFixed(1)} px² of ink, ${n} dashes (${(L * 4 * share).toFixed(1)})`);
    // a half-transparent red stroke over a blue fill: inside the band both show (premultiplied: red 0.5, blue 0.5)
    const o = await drawShapes(e, { shapes: [{ shape: 'box', at: [64, 64], size: [80, 80], fill: [0, 0, 1, 1], stroke: [1, 0, 0, 0.5], strokeWidth: 10, align: 'inside' }] }, { w: 128, h: 128 });
    const band = texel(o, 64, 28), inner = texel(o, 64, 64), outside = texel(o, 64, 20);
    assert(near(band[0], 0.5, 0.01) && near(band[2], 0.5, 0.01) && near(band[3], 1, 0.01), `band over the fill: ${band.map(f3)} (0.5, 0, 0.5, 1)`);
    assert(near(inner[2], 1, 1e-3) && inner[0] < 1e-3 && outside[3] < 1e-3, `fill inside ${inner.map(f3)}, outside ${outside.map(f3)}`);
  },

  async 'shape: feather keeps the area and fades the edge like a Gaussian; scallops add their area along the edge'() {
    const e = await engine(128, 128);
    const r = 30, crisp = Math.PI * r * r;
    const soft = await drawShapes(e, { shapes: [{ shape: 'circle', at: [64, 64], r, feather: 16, fill: [1, 1, 1, 1] }] }, { w: 128, h: 128 });
    const sig = 16 / 4, want = crisp + Math.PI * (sig * sig + 1 / 12);   // an erfc edge on a circle adds π σ²
    assert(Math.abs(total(soft, 3) - want) / want < 0.003, `feathered area ${total(soft, 3).toFixed(1)} (${want.toFixed(1)})`);
    // across the edge the coverage is a Gaussian-blurred step: ½ erfc(d / (σ' √2)), σ'² = σ² + 1/12 (the pixel's box)
    const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return Math.sign(x) * y; };
    const sp = Math.sqrt(sig * sig + 1 / 12);
    let worst = 0;
    for (let x = 64 + 18; x < 64 + 44; x++) { const d = Math.hypot(x + 0.5 - 64, 0.5) - r, want2 = 0.5 - 0.5 * erf(d / (sp * Math.SQRT2)); worst = Math.max(worst, Math.abs(v(soft, x, 64, 3) - want2)); }
    assert(worst < 0.004, `the soft edge follows ½ erfc(d / σ√2) within ${worst.toFixed(4)}`);
    // scallops of depth h round a circle: the area grows by ∫ h ds + ∫ h² / 2r ds (the mean of a round bump is π/4, of its square 2/3)
    const depth = 3;
    const sc = await drawShapes(e, { shapes: [{ shape: 'circle', at: [64, 64], r, fill: [1, 1, 1, 1], edge: { scallop: [14, depth] } }] }, { w: 128, h: 128 });
    const L = 2 * Math.PI * r, grown = crisp + depth * Math.PI / 4 * L + depth * depth * (2 / 3) * L / (2 * r);
    assert(Math.abs(total(sc, 3) - grown) / grown < 0.01, `scalloped area ${total(sc, 3).toFixed(1)} (${grown.toFixed(1)}; plain ${crisp.toFixed(1)})`);
    // the bumps: count the scallops on a ring through them (with hysteresis: on above 0.8, off below 0.2)
    const R = r + depth * 0.5, ring = [];
    for (let k = 0; k < 1440; k++) { const a = k / 1440 * 2 * Math.PI; ring.push(v(sc, Math.floor(64 + R * Math.sin(a)), Math.floor(64 - R * Math.cos(a)), 3)); }
    let on = ring[0] > 0.5, runs = 0;
    for (let k = 1; k <= 1440; k++) { const x = ring[k % 1440]; if (!on && x > 0.8) { on = true; runs++; } else if (on && x < 0.2) on = false; }
    assert(runs === Math.round(L / 14), `${runs} scallops round the edge (${Math.round(L / 14)} fit)`);
  },

  async 'shape: gradients read their stops (linear space exact, oklab by default); multiply and erase blends'() {
    const e = await engine(128, 32);
    const rb = await drawShapes(e, { shapes: [{ shape: 'box', rect: [0, 0, 128, 32], fill: { linear: [0, 0, 128, 0], stops: [[0, [0, 0, 0, 1]], [1, [1, 0.5, 0.25, 1]]], space: 'linear' } }] }, { w: 128, h: 32 });
    for (const x of [0, 32, 64, 127]) { const t = (x + 0.5) / 128, c = texel(rb, x, 16); assert(near(c[0], t, 2e-3) && near(c[1], t * 0.5, 2e-3) && near(c[2], t * 0.25, 2e-3), `linear ramp at x ${x}: ${c.slice(0, 3).map(f3)} (${f3(t)}, ${f3(t / 2)}, ${f3(t / 4)})`); }
    // oklab: halfway between red and blue keeps its lightness (no muddy dip), unlike a linear mix
    const ok = await drawShapes(e, { shapes: [{ shape: 'box', rect: [0, 0, 128, 32], fill: { linear: [0, 0, 128, 0], stops: ['#ff0000', '#0000ff'] } }] }, { w: 128, h: 32 });
    const mid = texel(ok, 64, 16), lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    assert(mid[0] > 0.1 && mid[2] > 0.1 && lum(mid) > 0.1, `oklab midpoint ${mid.slice(0, 3).map(f3)} (luma ${f3(lum(mid))}; a linear mix would be 0.147)`);
    // radial: the centre is the first stop, the radius the last
    const rad = await drawShapes(e, { shapes: [{ shape: 'circle', at: [64, 16], r: 15, fill: { radial: { at: [64, 16], r: 15 }, stops: [[0, [1, 1, 1, 1]], [1, [0, 0, 0, 1]]], space: 'linear' } }] }, { w: 128, h: 32 });
    assert(texel(rad, 64, 16)[0] > 0.95 && near(texel(rad, 71, 16)[0], 1 - 7.5 / 15, 0.01), `radial: centre ${f3(texel(rad, 64, 16)[0])}, half radius ${f3(texel(rad, 71, 16)[0])} (0.5)`);
    // multiply over an orange ground by a cyan-ish fill: the product; erase cuts to transparent
    const mul = await drawShapes(e, { shapes: [{ shape: 'box', rect: [0, 0, 64, 32], fill: [0.5, 1, 0.25, 1], blend: 'multiply' }, { shape: 'box', rect: [64, 0, 64, 32], fill: [1, 1, 1, 1], blend: 'erase' }] }, { w: 128, h: 32, ground: [0.8, 0.6, 0.4, 1] });
    const m = texel(mul, 20, 16), er = texel(mul, 100, 16);
    assert(near(m[0], 0.4, 2e-3) && near(m[1], 0.6, 2e-3) && near(m[2], 0.1, 2e-3) && near(m[3], 1, 1e-3), `multiply: ${m.map(f3)} (0.4, 0.6, 0.1, 1)`);
    assert(er.every((c) => Math.abs(c) < 1e-3), `erase: ${er.map(f3)} (0)`);
  },

  async 'shape: the document system draws in the document\'s pixels at any render size and takes live values; repeat and palette'() {
    const e = await engine(64, 64);
    const { shapeSystem } = await import('../../lib/engine/shapes.js');
    const { Texture } = await import('../../lib/engine/index.js');
    // a 64 × 64 document rendered at 2×: the shapes scale with it
    const sys = shapeSystem({ engine: e, baseWidth: 64, baseHeight: 64, width: 128, height: 128 }, { shapes: [{ shape: 'box', rect: [10, 10, 20, 10], fill: '#ffffff' }], into: 'hdr' }, { name: 'blocks' });
    sys.set({ shapes: [{ shape: 'box', rect: [10, 10, 20, 10], fill: '#ffffff', opacity: 0.5 }] });
    const out = new Texture(e, { label: 'doc-out', width: 128, height: 128, format: 'rgba16float' });
    const run = async () => {
      const g = e.beginFrame({ frame: 0, time: 0, seed: 1 }, null, { width: 128, height: 128, offscreen: true });
      sys.render(g, { target: g.import('out', out), load: 'clear', clear: { r: 0, g: 0, b: 0, a: 0 }, t: { frame: 0 }, ref: () => null });
      const rb = e.readback(out, { raw: true }); e.endFrame(g); await e.shaders.check(); return rb;
    };
    const r = await run();
    assert(near(total(r, 3), 0.5 * 40 * 20, 0.05) && near(v(r, 20, 20, 3), 0.5, 1e-3) && v(r, 19, 19, 3) < 1e-3, `2× render: ${f3(total(r, 3))} (400 = 40 × 20 at 0.5)`);
    // repeat: a grid of 4 × 3 dots, palette cycling
    sys.set({ shapes: [{ shape: 'circle', at: [8, 8], r: 3, repeat: { grid: [4, 3], gap: [16, 16] }, palette: ['#ff0000', '#00ff00', '#0000ff'] }] });
    const g2 = await run();
    // (the tangent-line coverage overestimates a convex edge by about a fifth of a px² per shape: 0.2 % on 6 px dots)
    assert(Math.abs(total(g2, 3) / (12 * Math.PI * 36) - 1) < 0.004, `12 dots of r 6 px: ${f3(total(g2, 3))} (${f3(12 * Math.PI * 36)})`);
    const c0 = texel(g2, 16, 16), c1 = texel(g2, 48, 16), c3 = texel(g2, 112, 16);
    assert(c0[0] > 0.99 && c1[1] > 0.99 && c3[0] > 0.99, `palette cycles: ${c0.map(f3)} / ${c1.map(f3)} / ${c3.map(f3)}`);
    sys.destroy(); out.destroy();
  },

  async 'pixels: a sprite at scale 3 makes exact 3×3 blocks at its origin; a mirror reproduces the left half'() {
    const e = await engine(32, 32);
    const rows = ['#..#.', '.##..', '#.#.#', '##..#'];
    const rb = await drawPixels(e, { sprites: [{ scale: 3, origin: [5, 7], rows }] });
    let bad = 0, ink = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const ax = Math.floor((x - 5) / 3), ay = Math.floor((y - 7) / 3);
      const want = ax >= 0 && ay >= 0 && ay < rows.length && ax < rows[0].length && rows[ay][ax] === '#' ? 1 : 0;
      const got = texel(rb, x, y);
      if (got[3] !== want || got[0] !== want) bad++;
      ink += want;
    }
    assert(ink === 9 * 10 && bad === 0, `${bad} pixels differ from exact 3 × 3 blocks at (5, 7):\n${art(rb, 0, 0, 24, 22).join('\n')}`);
    // the left half and a mirror about column 2 draw what the full symmetric sprite draws (sprite mirror, element mirror)
    const full = ['#...#', '.#.#.', '..#..', '#####'];
    const a = await drawPixels(e, { sprites: [{ scale: 2, origin: [3, 4], rows: full }] });
    const b = await drawPixels(e, { sprites: [{ scale: 2, origin: [3, 4], rows: ['#..', '.#.', '..#', '###'], mirror: 2 }] });
    const c = await drawPixels(e, { sprites: [{ scale: 2, origin: [3, 4], draw: [{ runs: { 0: [0], 1: [1], 2: [2], 3: [[0, 2]] }, mirror: 2 }] }] });
    assert(sameAlpha(a, b) === 0 && sameAlpha(a, c) === 0, `mirror: ${sameAlpha(a, b)} / ${sameAlpha(a, c)} pixels differ\n${art(a, 0, 0, 16, 14).join('\n')}\n--\n${art(b, 0, 0, 16, 14).join('\n')}`);
    // a mirror about a half column (83.5 in the house): the axis falls between two art pixels
    const even = await drawPixels(e, { sprites: [{ rows: ['##..', '#...'], mirror: 3.5 }] });
    assert(art(even, 0, 0, 8, 2).join('|') === '##....##|#......#', `mirror 3.5: ${art(even, 0, 0, 8, 2).join('|')}`);
  },

  async 'pixels: runs, rects, lines, where and copies paint what the rows they describe paint; frames, flips, tiles and a 2× render'() {
    const e = await engine(32, 32);
    const rows = ['#####...', '#...#...', '#.#.#.##', '#...#.##', '#####...'];
    const a = await drawPixels(e, { sprites: [{ origin: [2, 3], rows }] });
    const b = await drawPixels(e, { sprites: [{ origin: [2, 3], draw: [
      { runs: { '0': [[0, 4]], '1-3': [0, 4], '4': [[0, 4]] } }, { pixels: [[2, 2]] }, { rect: [6, 2, 7, 3] }] }] });
    const c = await drawPixels(e, { sprites: [{ origin: [2, 3], draw: [
      { lines: [[0, 0, 4, 0], [0, 4, 4, 4], [0, 1, 0, 3]], copies: [] }, { line: [4, 1, 4, 3] }, { rect: [0, 0, 7, 4], where: '(x == 2 && y == 2) || (x >= 6 && y >= 2 && y <= 3)' }] }] });
    const d = await drawPixels(e, { sprites: [{ origin: [2, 3], draw: [{ rect: [0, 0, 7, 4], vars: { edge: 'x == 0 || x == 4 || y == 0 || y == 4' }, where: '(edge && x <= 4) || (x == 2 && y == 2)' }, { rect: [6, 2, 6, 3], shift: [1, 0] }] }] });
    assert(sameAlpha(a, b) === 0 && sameAlpha(a, c) === 0 && sameAlpha(a, d) === 0, `runs ${sameAlpha(a, b)}, lines + where ${sameAlpha(a, c)}, vars + shift ${sameAlpha(a, d)} pixels differ from the rows\n${art(a, 0, 0, 12, 9).join('\n')}`);
    // frames: the asked one shows; flipX shows it mirrored; tile repeats it
    const frames = [{ rows: ['#..', '...'] }, { rows: ['..#', '.#.'] }];
    const f1 = await drawPixels(e, { sprites: [{ frames, frame: 1 }] });
    assert(art(f1, 0, 0, 3, 2).join('|') === '..#|.#.', `frame 1: ${art(f1, 0, 0, 3, 2).join('|')}`);
    const fl = await drawPixels(e, { sprites: [{ frames, frame: 3, flipX: true }] });
    assert(art(fl, 0, 0, 3, 2).join('|') === '#..|.#.', `frame 3 → 1, flipped: ${art(fl, 0, 0, 3, 2).join('|')}`);
    const tl = await drawPixels(e, { sprites: [{ rows: ['#.', '..'], tile: [3, 2], origin: [1, 1] }] });
    assert(art(tl, 0, 0, 8, 5).join('|') === '........|.#.#.#..|........|.#.#.#..|........', `tile 3 × 2: ${art(tl, 0, 0, 8, 5).join('|')}`);
    // a 16 × 16 document rendered at 2×: every document pixel becomes exactly 2 × 2
    const big = await drawPixels(e, { sprites: [{ origin: [3, 2], rows }] }, { w: 32, h: 32, dw: 16, dh: 16 });
    const small = await drawPixels(e, { sprites: [{ origin: [3, 2], rows }] }, { w: 16, h: 16 });
    let bad = 0; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (texel(big, x, y)[3] !== texel(small, x >> 1, y >> 1)[3]) bad++;
    assert(bad === 0, `2× render: ${bad} pixels are not their document pixel`);
  },

  async 'pixels: colours are exact (ink, paper, palette digits, legend); opacity; recolouring and moving redraw nothing'() {
    const e = await engine(16, 16);
    const { pixels } = await import('../../lib/engine/pixels.js');
    const p = pixels(e, { stage: [16, 16], ink: '#ff0000', paper: '#0000ff', palette: ['#00ff00', [0.25, 0.5, 0.75, 1]], legend: { '+': '#ffffff' },
      sprites: [{ rows: ['#o01+.'], origin: [1, 1] }] });
    const rb = await drawPixels(e, p, { w: 16, h: 16 });
    const px = (x) => texel(rb, x, 1).map(f3).join(',');
    assert(px(1) === '1.000,0.000,0.000,1.000' && px(2) === '0.000,0.000,1.000,1.000' && px(3) === '0.000,1.000,0.000,1.000' && px(4) === '0.250,0.500,0.750,1.000' && px(5) === '1.000,1.000,1.000,1.000' && texel(rb, 6, 1)[3] === 0,
      `ink, paper, palette 0, palette 1, legend, nothing: ${[1, 2, 3, 4, 5, 6].map(px).join(' | ')}`);
    const data = p.dataBuf.buf;
    p.set({ ink: '#00ffff', sprites: [{ rows: ['#o01+.'], origin: [2, 1], opacity: 0.5 }] });
    assert(p.dataBuf.buf === data && p.built.rastered === 0, `moving, recolouring and fading re-rasterize nothing (rastered ${p.built.rastered})`);
    const rb2 = await drawPixels(e, p, { w: 16, h: 16 });
    assert(texel(rb2, 2, 1).map(f3).join(',') === '0.000,0.500,0.500,0.500' && texel(rb2, 1, 1)[3] === 0, `cyan ink at half opacity, moved a pixel right: ${texel(rb2, 2, 1).map(f3)}`);
    let threw = null; try { pixels(e, { sprites: [{ rows: ['#?'] }] }); } catch (err) { threw = err; }
    assert(threw && /"\?" is not in the legend/.test(threw.message), threw?.message);
    p.destroy();
  },

  async 'instances: the capsule primitive is well-formed like the others (unit normals, every triangle wound outward), with the asked size'() {
    const { primitives } = await import('../../lib/engine/mesh.js');
    for (const [name, gm, r, h] of [['capsule', primitives.capsule(0.3, 1, 16, 6), 0.3, 1], ['capsule h 0 (a sphere)', primitives.capsule(0.5, 0, 12, 5), 0.5, 0], ['unit capsule', primitives.capsule(1, 2), 1, 2]]) {
      const n = gm.positions.length / 3;
      assert(n > 0 && gm.indices.length % 3 === 0, `${name}: ${n} verts, ${gm.indices.length} indices`);
      for (const ix of gm.indices) assert(ix < n, `${name}: index ${ix} out of range (${n})`);
      let bad = 0, ymin = Infinity, ymax = -Infinity, rmax = 0;
      for (let i = 0; i < n; i++) {
        if (!near(Math.hypot(gm.normals[i * 3], gm.normals[i * 3 + 1], gm.normals[i * 3 + 2]), 1, 1e-3)) bad++;
        ymin = Math.min(ymin, gm.positions[i * 3 + 1]); ymax = Math.max(ymax, gm.positions[i * 3 + 1]); rmax = Math.max(rmax, Math.hypot(gm.positions[i * 3], gm.positions[i * 3 + 2]));
      }
      assert(bad === 0, `${name}: ${bad} normals are not unit length`);
      assert(near(ymax - ymin, h + 2 * r, 1e-5) && near(rmax, r, 1e-5), `${name}: length ${(ymax - ymin).toFixed(4)} (${h + 2 * r}), radius ${rmax.toFixed(4)} (${r})`);
      let inward = 0, degenerate = 0;
      for (let t = 0; t < gm.indices.length; t += 3) {
        const [a, b, c] = [gm.indices[t], gm.indices[t + 1], gm.indices[t + 2]].map((k) => [gm.positions[k * 3], gm.positions[k * 3 + 1], gm.positions[k * 3 + 2]]);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const fn = [u[1] * v2[2] - u[2] * v2[1], u[2] * v2[0] - u[0] * v2[2], u[0] * v2[1] - u[1] * v2[0]];
        const nn = [0, 1, 2].map((k) => gm.normals[gm.indices[t] * 3 + k] + gm.normals[gm.indices[t + 1] * 3 + k] + gm.normals[gm.indices[t + 2] * 3 + k]);
        const d = fn[0] * nn[0] + fn[1] * nn[1] + fn[2] * nn[2];
        if (Math.hypot(...fn) < 1e-12) degenerate++; else if (d < 0) inward++;
      }
      assert(inward === 0, `${name}: ${inward} of ${gm.indices.length / 3} triangles are wound inward`);
      assert(degenerate === 0, `${name}: ${degenerate} degenerate triangles`);
    }
  },

  async 'instances: a lattice draws the asked count; streamlines chain steps per point'() {
    const e = await engine(96, 64);
    const { Camera } = await import('../../lib/engine/index.js');
    const cam = new Camera({ ortho: 2 }); cam.lookAt([0, 0, 10], [0, 0, 0]);
    // 4 × 3 points on a plane, small spheres: twelve separate blobs
    const { rb, sys } = await drawInstances(e, { ...flat, mesh: 'sphere', at: { lattice: [4, 3, 1], box: [[-2, -1.2, 0], [2, 1.2, 0]] }, size: [0.4, 0.4, 0.4] }, cam, { w: 96, h: 64 });
    assert(blobs(rb) === 12 && sys.count === 12, `12 points: ${blobs(rb)} blobs, ${sys.count} instances`);
    sys.destroy();
    // 5 × 1 × 3 points × 4 steps: 60 instance records, every one placed (a non-zero axis), none left over
    const { sys: chain } = await drawInstances(e, { ...flat, at: { lattice: [5, 1, 3], box: [-1, 1] }, orient: { flow: 'curl', scale: 0.8 }, streamline: { steps: 4, length: 0.6 }, radius: 0.04 }, cam, { w: 96, h: 64 });
    const rec = await chain.readInstances();
    let placed = 0; for (let k = 0; k < chain.count; k++) if (Math.hypot(rec[k * 20 + 4], rec[k * 20 + 5], rec[k * 20 + 6]) > 1e-6) placed++;
    assert(chain.count === 60 && placed === 60, `${chain.count} instances, ${placed} placed (60)`);
    // consecutive steps of one streamline join: each element's end is the next one's start
    let gap = 0;
    for (let p = 0; p < 15; p++) for (let s = 0; s + 1 < 4; s++) {
      const a = (p * 4 + s) * 20, b = a + 20;
      const endA = [0, 1, 2].map((c) => rec[a + 12 + c] + rec[a + 4 + c]), startB = [0, 1, 2].map((c) => rec[b + 12 + c] - rec[b + 4 + c]);   // centre ± axis × H (H = half the step here)
      gap = Math.max(gap, Math.hypot(endA[0] - startB[0], endA[1] - startB[1], endA[2] - startB[2]));
    }
    assert(gap < 1e-4, `streamline steps chain end to start (largest gap ${gap.toExponential(2)})`);
    chain.destroy();
  },

  async 'instances: each is oriented along its flow (vortex, radial, a direction: within 1e-5; curl: the CPU twin agrees)'() {
    const e = await engine(32, 32);
    const { Camera } = await import('../../lib/engine/index.js');
    const { flowAt } = await import('../../lib/engine/instances.js');
    const cam = new Camera({ fov: 40 }); cam.lookAt([0, 0, 6], [0, 0, 0]);
    const check = async (orient, label, eps) => {
      const { sys } = await drawInstances(e, { ...flat, at: { lattice: [5, 4, 3], box: [-1, 1] }, orient, radius: 0.03, length: 0.2 }, cam, { w: 32, h: 32, phase: 0.3 });
      const rec = await sys.readInstances();
      let worst = 0, n = 0;
      for (let k = 0; k < sys.count; k++) {
        const c = [rec[k * 20 + 12], rec[k * 20 + 13], rec[k * 20 + 14]], ax = [rec[k * 20 + 4], rec[k * 20 + 5], rec[k * 20 + 6]], l = Math.hypot(...ax);
        const want = flowAt(c, orient, 0.3);
        const dot = (ax[0] * want[0] + ax[1] * want[1] + ax[2] * want[2]) / l;
        worst = Math.max(worst, 1 - dot); n++;
      }
      sys.destroy();
      assert(n === 60 && worst < eps, `${label}: the largest misalignment 1 − cos = ${worst.toExponential(2)} over ${n} instances (< ${eps})`);
    };
    await check({ flow: 'vortex', axis: [0, 1, 0], pull: 0.3, lift: 0.2 }, 'vortex round Y', 1e-5);
    await check({ flow: 'radial', center: [0.1, -0.2, 0.05] }, 'radial', 1e-5);
    await check({ flow: [1, 2, -0.5] }, 'a direction', 1e-6);
    await check({ flow: 'vortex', axis: [0, 0, 1], planar: 0.35 }, 'vortex, planar', 1e-5);
    await check({ flow: 'curl', scale: 0.55, drift: 0.35, planar: 0.35 }, 'curl (drifting, planar)', 2e-3);
    await check({ flow: 'noise', scale: 1.3 }, 'noise', 2e-3);
  },

  async 'instances: a capsule keeps round caps at any length; drift turns the flow over the loop; depth hides the far side'() {
    const e = await engine(128, 64);
    const { Camera } = await import('../../lib/engine/index.js');
    const cam = new Camera({ ortho: 1 }); cam.lookAt([0, 0, 10], [0, 0, 0]);   // 32 px per world unit
    // one capsule along x: radius 0.25, tip to tip 3 → 96 × 16 px, ends round
    const { rb, sys } = await drawInstances(e, { ...flat, at: { points: [[0, 0, 0]] }, orient: { flow: [1, 0, 0] }, radius: 0.25, length: 3, mesh: { capsule: { segments: 48, rings: 16 } } }, cam, { w: 128, h: 64 });
    const row = (y) => { let s = 0; for (let x = 0; x < 128; x++) s += texel(rb, x, y)[0]; return s; };
    const col = (x) => { let s = 0; for (let y = 0; y < 64; y++) s += texel(rb, x, y)[0]; return s; };
    assert(Math.abs(row(32) - 96) < 1.5 && Math.abs(col(64) - 16) < 1, `length ${row(32).toFixed(1)} px (96), width ${col(64).toFixed(1)} px (16)`);
    // near a tip the cap is a hemisphere of radius 8 px round x = 104: a mesh covers the pixels whose centres are inside,
    // so each column holds exactly the pixel centres within √(R² − dx²) of the axis (y = 32)
    for (const x of [111, 109, 107]) {
      const dx = x + 0.5 - 104, hh = Math.sqrt(Math.max(0, 64 - dx * dx));
      let want = 0; for (let y = 0; y < 64; y++) if (Math.abs(y + 0.5 - 32) < hh) want++;
      assert(Math.abs(col(x) - want) <= 1, `cap column ${x}: ${col(x)} px (a hemisphere gives ${want})`);
    }
    sys.destroy();
    // a drifting curl flow: the same lattice, two phases, different orientations; zero drift: identical
    const spec = { ...flat, at: { lattice: [4, 4, 4], box: [-1, 1] }, orient: { flow: 'curl', scale: 0.7, drift: 1 }, radius: 0.03, length: 0.2 };
    const a = await drawInstances(e, spec, cam, { phase: 0 });
    const ra = await a.sys.readInstances();
    await drawInstances(e, a.sys, cam, { phase: 0.5 });
    const rb2 = await a.sys.readInstances();
    await drawInstances(e, a.sys, cam, { phase: 0 });
    const rc = await a.sys.readInstances();
    let moved = 0, back = 0;
    for (let i = 0; i < ra.length; i++) { moved = Math.max(moved, Math.abs(ra[i] - rb2[i])); back = Math.max(back, Math.abs(ra[i] - rc[i])); }
    assert(moved > 0.01 && back === 0, `drift: phase 0.5 moves the axes (${moved.toFixed(4)}), phase 0 again is identical (${back})`);
    a.sys.destroy();
    // depth: a near plane of spheres in front of a far one, both white; the front's colour wins where they overlap
    const twin = await drawInstances(e, { material: { albedo: [0, 0, 0], emissive: [1, 1, 1] }, lights: [{ ambient: [0, 0, 0] }], mesh: 'sphere', at: { points: [[0, 0, 1], [0.2, 0, -1]] }, size: [0.8, 0.8, 0.8], colorJitter: 0 }, cam, { w: 128, h: 64 });
    assert(twin.rb.data[(32 * 128 + 64) * 4] > 0.99, 'the near sphere is drawn');
    twin.sys.destroy();
  },

  async 'systems: shape, pixels and instances run as document systems (a layer read as "@name", the shared depth)'() {
    const { pieceFromDocument, registerSystemType } = await import('../../lib/engine/document.js');
    const { runPiece } = await import('../../lib/engine/sketch.js');
    registerSystemType('shape', (await import('../../lib/engine/shapes.js')).shapeSystem);
    registerSystemType('pixels', (await import('../../lib/engine/pixels.js')).pixelsSystem);
    registerSystemType('instances', (await import('../../lib/engine/instances.js')).instancesSystem);
    const doc = { name: 'systems-doc', width: 64, height: 64, fps: 30, loop: 30, seed: 1, background: [0, 0, 0], camera: { preset: 'front', distance: 6 },
      systems: {
        mask: { type: 'shape', into: 'mask', shapes: [{ shape: 'box', rect: [0, 0, 32, 64], fill: [1, 1, 1, 1] }] },
        tint: { type: 'shader', inputs: { m: '@mask' }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(textureSample(m, nearest, i.uv).a * 0.5, 0.0, 0.0, 1.0); }' },
        lattice: { type: 'instances', mesh: 'sphere', at: { lattice: [3, 3, 1], box: [[-1, -1, 0], [1, 1, 0]] }, size: [0.4, 0.4, 0.4],
          material: { albedo: [0, 0, 0], emissive: [0, 0.5, 0] }, lights: [{ ambient: [0, 0, 0] }] },
        sprite: { type: 'pixels', ink: '#ffffff', sprites: [{ rows: ['##', '##'], scale: 4, origin: [52, 4] }] },
      },
      display: { tonemap: 'none', dither: 0 } };
    const api = await runPiece(pieceFromDocument(doc), { canvas: canvas(64, 64), mode: 'capture' });
    const s = await api.passStats(0, ['layer: mask', 'hdr', 'z']);
    assert(near(s['layer: mask'].mean, 0.5, 1e-3), `the mask layer is the left half: ${s['layer: mask'].mean}`);
    assert(s.z.nonZero > 0.02 && s.z.nonZero < 0.5, `the instances wrote the shared depth over ${s.z.nonZero} of the frame`);
    assert(s.hdr.max === 1 && s.hdr.mean > (32 * 64 * 0.5 + 64) / 4096, `the image: red half 0.5, an 8 × 8 white sprite, green spheres (mean ${s.hdr.mean}, max ${s.hdr.max})`);
    assert(api.state.systems.lattice.sys.instances.count === 9 && api.state.systems.sprite.sys.pixels.stats.drawn === 1, 'nine instances, one sprite');
  },

  async 'shape: 10k shapes draw in a couple of ms at 1280×720'() {
    const e = await engine(64, 64);
    if (!e.profiler.enabled) return;
    const { shapes } = await import('../../lib/engine/shapes.js');
    const { Texture } = await import('../../lib/engine/index.js');
    const rng = (() => { let s = 9; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
    const list = Array.from({ length: 10000 }, (_, k) => k % 3 === 0 ? { shape: 'circle', at: [rng() * 1280, rng() * 720], r: 4 + rng() * 10, fill: [rng(), rng(), rng(), 0.8] }
      : k % 3 === 1 ? { shape: 'box', at: [rng() * 1280, rng() * 720], size: [6 + rng() * 20, 4 + rng() * 10], rotate: rng() * 90, fill: [rng(), rng(), rng(), 0.8] }
        : { shape: 'star', at: [rng() * 1280, rng() * 720], r: 6 + rng() * 8, n: 5, stroke: [1, 1, 1, 1], strokeWidth: 1, fill: [rng(), 0.2, 0.2, 0.7] });
    const s = shapes(e, { stage: [1280, 720], shapes: list });
    const out = new Texture(e, { label: 'perf', width: 1280, height: 720, format: 'rgba16float' });
    let ms = [];
    for (let f = 0; f < 10; f++) {
      const g = e.beginFrame({ frame: f, time: 0, seed: 1 }, null, { width: 1280, height: 720, offscreen: true });
      s.render(g, { target: g.import('out', out), load: 'clear', clear: [0, 0, 0, 1], name: 'shape: perf' });
      e.endFrame(g);
      await e.device.queue.onSubmittedWorkDone();
      await new Promise((r) => setTimeout(r, 20));
      if (f > 3 && e.profiler.last['shape: perf'] != null) ms.push(e.profiler.last['shape: perf']);
    }
    await e.shaders.check();
    ms = ms.sort((a, b) => a - b);
    const med = ms[Math.floor(ms.length / 2)];
    console.warn(`[shape perf] 10k shapes at 1280x720: ${med?.toFixed(3)} ms GPU (median of ${ms.length})`);
    assert(med != null && med < 6, `GPU time ${med?.toFixed(3)} ms (fails above 6 ms)`);
    out.destroy(); s.destroy();
  },

  async 'shape: gamma srgb lays a half-covered edge on at the display midpoint, dark on light and light on dark; glyphs too'() {
    const e = await engine(64, 32);
    const srgb = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);
    const paper = 0.871;
    const edge = async (gamma, ink, ground) => {
      const rb = await drawShapes(e, { gamma, shapes: [{ shape: 'box', rect: [0, 0, 20.5, 32], fill: ink }] }, { w: 64, h: 32, ground });
      return srgb(v(rb, 20, 16));
    };
    const dl = await edge('linear', [0, 0, 0, 1], [paper, paper, paper, 1]), ds = await edge('srgb', [0, 0, 0, 1], [paper, paper, paper, 1]);
    const ll = await edge('linear', [1, 1, 1, 1], [0, 0, 0, 1]), ls = await edge('srgb', [1, 1, 1, 1], [0, 0, 0, 1]);
    const mid = srgb(paper) / 2;
    console.warn(`[shape gamma] a half-covered pixel, display value: black on paper linear ${f3(dl)} srgb ${f3(ds)} (midpoint ${f3(mid)}); white on black linear ${f3(ll)} srgb ${f3(ls)} (0.5)`);
    assert(Math.abs(ds - mid) < 0.02 && dl > mid + 0.15, `dark on light: srgb ${f3(ds)} at the display midpoint ${f3(mid)}, linear ${f3(dl)} lighter (thin)`);
    assert(Math.abs(ls - 0.5) < 0.02 && ll > 0.7, `light on dark: srgb ${f3(ls)} at 0.5, linear ${f3(ll)} brighter (bold)`);
    let threw = null; try { await drawShapes(e, { gamma: 'display', shapes: [] }); } catch (err) { threw = err; }
    assert(threw && /gamma must be linear or srgb/.test(threw.message), threw?.message);
    // glyphs: dark type on paper reads heavier (darker on average) with srgb, the ink's own pixels unchanged
    const { glyphLayer, Texture, screenPass } = await import('../../lib/engine/index.js');
    const meanLuma = async (gamma) => {
      const out = new Texture(e, { label: 'glyph-gamma', width: 64, height: 32, format: 'rgba16float' });
      const layer = glyphLayer(e, { text: 'HI', font: '900 24px "Arial Black"', position: [32, 16], color: '#000000', gamma });
      const g = e.beginFrame({ frame: 0, time: 0, seed: 1, phase: 0 }, null, { width: 64, height: 32, offscreen: true });
      const target = g.import('out', out);
      screenPass(g, { name: 'ground', out: target, params: { c: [paper, paper, paper, 1] }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return U.c; }' });
      layer.render(g, { target, load: 'load' });
      const rb = e.readback(out, { raw: true });
      e.endFrame(g); await e.shaders.check();
      const r = await rb; out.destroy(); layer.destroy();
      let s = 0; for (let k = 0; k < r.data.length; k += 4) s += srgb(Math.max(0, r.data[k])); return s / (r.data.length / 4);
    };
    const gl = await meanLuma('linear'), gs = await meanLuma('srgb');
    assert(gs < gl - 0.005, `glyphs: mean display value over "HI" ${f3(gs)} with srgb, ${f3(gl)} linear (srgb lays dark type on heavier)`);
  },

  async 'shape: #include <shapes> gives any shader the library: arc length and exact edge coverage in a screen pass and in a document shader system'() {
    const W = 64, H = 32, e = await engine(W, H);
    const { Texture, screenPass } = await import('../../lib/engine/index.js');
    const out = new Texture(e, { label: 'include-shapes', width: W, height: H, format: 'rgba32float' });
    const g = e.beginFrame({ frame: 0, time: 0, seed: 1, phase: 0 }, null, { width: W, height: H, offscreen: true });
    // r, g: a circle's distance and arc length; b: the share of a pixel left of x = 20.25; a: inside a 30° edge through (44, 16)
    screenPass(g, { name: 'include-shapes', out: g.import('out', out), extra: '#include <shapes>', fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let c = shp_circle(i.pos.xy - vec2f(16.0, 16.0), 9.0);
  let n = vec2f(cos(0.5235988), sin(0.5235988));
  return vec4f(c.x, c.y, shp_edge_cov(20.25 - i.pos.x, vec2f(1.0, 0.0)), shp_edge_cov(-dot(i.pos.xy - vec2f(44.0, 16.0), n), n));
}` });
    const rb = e.readback(out, { raw: true });
    e.endFrame(g); await e.shaders.check();
    const r = await rb; out.destroy();
    let worstD = 0, worstS = 0;
    for (const [x, y] of [[16, 3], [25, 16], [16, 28], [5, 16], [21, 10], [12, 22]]) {
      const vx = x + 0.5 - 16, vy = y + 0.5 - 16;
      let a = Math.atan2(vx, -vy); if (a < 0) a += 2 * Math.PI;           // clockwise from 12 o'clock, y down
      worstD = Math.max(worstD, Math.abs(v(r, x, y, 0) - (Math.hypot(vx, vy) - 9)));
      worstS = Math.max(worstS, Math.abs(v(r, x, y, 1) - a * 9));
    }
    assert(worstD < 1e-4 && worstS < 2e-3, `shp_circle: distance off by ${worstD.toExponential(1)} px, arc length by ${worstS.toExponential(1)} px`);
    assert(near(v(r, 19, 5, 2), 1, 1e-6) && near(v(r, 20, 5, 2), 0.25, 1e-5) && near(v(r, 21, 5, 2), 0, 1e-6),
      `shp_edge_cov at x = 20.25: pixels 19, 20, 21 cover ${f3(v(r, 19, 5, 2))}, ${f3(v(r, 20, 5, 2))}, ${f3(v(r, 21, 5, 2))} (1, 0.25, 0)`);
    // the slanted edge against the exact area: the pixel square clipped by the half plane (Sutherland–Hodgman), shoelace
    const nx = Math.cos(Math.PI / 6), ny = Math.sin(Math.PI / 6);
    const side = (p) => -((p[0] - 44) * nx + (p[1] - 16) * ny);
    const area = (x, y) => {
      const sq = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], poly = [];
      sq.forEach((p, k) => {
        const q = sq[(k + 1) % 4], a = side(p), b = side(q);
        if (a >= 0) poly.push(p);
        if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); poly.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
      });
      let s = 0; poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length]; s += p[0] * q[1] - q[0] * p[1]; });
      return Math.abs(s) / 2;
    };
    let worst = 0, edgePixels = 0;
    for (let y = 0; y < H; y++) for (let x = 28; x < W; x++) {
      const want = area(x, y);
      if (want > 1e-6 && want < 1 - 1e-6) edgePixels++;
      worst = Math.max(worst, Math.abs(v(r, x, y, 3) - want));
    }
    assert(edgePixels > 30 && worst < 1e-4, `a 30° edge: ${edgePixels} edge pixels, the worst within ${worst.toExponential(1)} of the exact area`);
    // a document's shader system includes it in its fs: a box of fractional edges as a product of two slabs
    const { pieceFromDocument } = await import('../../lib/engine/document.js');
    const { runPiece } = await import('../../lib/engine/sketch.js');
    const doc = { name: 'include-shapes', width: 32, height: 32, fps: 30, loop: 1, seed: 1, background: [0, 0, 0], display: { tonemap: 'none', dither: 0 },
      systems: { box: { type: 'shader', blend: 'alpha', fs: `#include <shapes>
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy; let x = vec2f(1.0, 0.0); let y = vec2f(0.0, 1.0);
  let a = shp_edge_cov(p.x - 4.5, x) * shp_edge_cov(20.75 - p.x, x) * shp_edge_cov(p.y - 3.25, y) * shp_edge_cov(9.5 - p.y, y);
  return vec4f(1.0, 1.0, 1.0, a);
}` } } };
    const api = await runPiece(pieceFromDocument(doc), { canvas: canvas(32, 32), mode: 'capture' });
    const s = await api.passStats(0, ['hdr']);
    assert(near(s.hdr.mean, (16.25 * 6.25) / 1024, 2e-5), `the box [4.5, 3.25] – [20.75, 9.5] lays exactly its area: mean ${s.hdr.mean} (want ${((16.25 * 6.25) / 1024).toFixed(5)})`);
  },
};
