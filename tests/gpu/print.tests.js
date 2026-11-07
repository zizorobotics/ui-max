// print.js and image.js on the GPU. Every name starts with "print:" (node tools/test-gpu.mjs --module print).
import { engine, canvas, assert } from './harness.js';

const P = await import('../../lib/engine/print.js');
const I = await import('../../lib/engine/image.js');
const PT = await import('../../lib/engine/patterns.js');
const S = await import('../../lib/engine/scatter.js');
const { screenPass, blur } = await import('../../lib/engine/post.js');

// one frame: a source drawn by `srcFs` (a fragment body: i.uv, i.pos, U.k), then fn(graph, src) → handle.
// Returns { out } (raw floats) plus every texture named in `names` (raw).
async function frame(e, W, H, srcFs, fn, { names = [], k = 0, frameNo = 0, camera = null } = {}) {
  const g = e.beginFrame({ frame: frameNo, time: frameNo / 30, seed: 1 }, camera);
  const src = g.texture('src', { format: 'rgba16float', width: W, height: H });
  screenPass(g, { name: 'src', out: src, params: { k }, fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { ${srcFs} }` });
  const out = fn(g, src);
  g.pin(out);
  const rb = e.readback(out, { raw: true });
  const extra = names.map((n) => { const h = g.find(n); assert(h, `no texture named ${n} in the frame`); g.pin(h); return e.readback(h, { raw: true }); });
  e.endFrame(g);
  await e.shaders.check();
  const r = { out: await rb };
  (await Promise.all(extra)).forEach((x, i) => { r[names[i]] = x; });
  return r;
}
const levelsOf = (rb, L = 2, ch = 1) => { const n = rb.width * rb.height, o = new Uint8Array(n * ch); for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) o[i * ch + c] = Math.round(rb.data[i * 4 + c] * (L - 1)); return o; };
const tonesOf = (rb, ch = 1) => { const n = rb.width * rb.height, o = new Float32Array(n * ch); for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) o[i * ch + c] = rb.data[i * 4 + c]; return o; };
const mismatches = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; };
// ink share of a region of a raw readback: luma under 0.5 counts as ink
const inkIn = (rb, x0 = 0, y0 = 0, x1 = rb.width, y1 = rb.height) => { let s = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * rb.width + x) * 4; s += (0.2126 * rb.data[i] + 0.7152 * rb.data[i + 1] + 0.0722 * rb.data[i + 2]) < 0.5 ? 1 : 0; } return s / ((x1 - x0) * (y1 - y0)); };
const meanInk = (rb, x0 = 0, y0 = 0, x1 = rb.width, y1 = rb.height) => { let s = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += 1 - rb.data[(y * rb.width + x) * 4]; return s / ((x1 - x0) * (y1 - y0)); };
const at = (rb, x, y) => { const i = (y * rb.width + x) * 4; return [rb.data[i], rb.data[i + 1], rb.data[i + 2]]; };
const f3 = (x) => (+x).toFixed(3);
const PATTERN = 'let p = i.pos.xy; let v = 0.5 + 0.35 * sin(p.x * 0.11) * cos(p.y * 0.07) + 0.1 * sin((p.x + p.y) * 0.031); return vec4f(vec3f(v * v), 1.0);';
const lumaAt = (rb, x, y) => { const i = (y * rb.width + x) * 4; return 0.2126 * rb.data[i] + 0.7152 * rb.data[i + 1] + 0.0722 * rb.data[i + 2]; };
const srgbToLinear = (s) => (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4));
// connected components of a boolean grid (4-neighbour)
function components(w, h, on) {
  const seen = new Uint8Array(w * h); let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y) || seen[y * w + x]) continue;
    n++; const st = [[x, y]]; seen[y * w + x] = 1;
    while (st.length) { const [cx, cy] = st.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[ny * w + nx] && on(nx, ny)) { seen[ny * w + nx] = 1; st.push([nx, ny]); } } }
  }
  return n;
}
// a scatter rendered into a target of W × H (stage = the same size unless given); returns the raw readback
async function scatterFrame(e, W, H, opts, { frameNo = 0, loop = 0, clear = [0, 0, 0, 1], under = null, image = null, size = null } = {}) {
  const sc = S.scatter(e, { stage: [W, H], ...opts });
  const g = e.beginFrame({ frame: frameNo, time: frameNo / 30, seed: 1 });
  const target = g.texture('target', size ? { format: 'rgba16float', width: size[0], height: size[1] } : { format: 'rgba16float' });
  if (under) screenPass(g, { name: 'under', out: target, fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { ${under} }` });
  sc.render(g, { target, load: under ? 'load' : 'clear', clear, t: { frame: frameNo, loop }, image });
  g.pin(target); const rb = e.readback(target, { raw: true }); e.endFrame(g); await e.shaders.check();
  const out = await rb; out.layout = sc.last; sc.destroy();
  return out;
}
const COLOR_PATTERN = 'let p = i.pos.xy; return vec4f(0.5 + 0.4 * sin(p.x * 0.09), 0.5 + 0.4 * cos(p.y * 0.12), 0.3 + 0.25 * sin((p.x - p.y) * 0.05), 1.0);';
const KERNELS = Object.keys(P.DIFFUSION_KERNELS);

export const tests = {
  async 'print: every diffusion kernel × wavefront / serpentine scan / tiles, mono and colour 3-level, equals the CPU reference bit for bit'() {
    const W = 96, H = 80, e = await engine(W, H);
    const modes = [['wavefront', { tile: 0 }], ['serpentine', { tile: 0, serpentine: 1 }], ['tiles 24', { tile: 24 }], ['serpentine tiles 16', { tile: 16, serpentine: 1 }]];
    for (const kernel of KERNELS) for (const [label, opts] of modes) {
      const r = await frame(e, W, H, PATTERN, (g, src) => P.errorDiffuse(g, src, { kernel, ...opts }), { names: ['errorDiffuse-tone', 'errorDiffuse-levels'] });
      const d = mismatches(levelsOf(r['errorDiffuse-levels']), P.errorDiffuseCPU(tonesOf(r['errorDiffuse-tone']), W, H, { kernel, ...opts }));
      assert(d === 0, `${kernel} ${label}: ${d} of ${W * H} cells differ from the CPU reference`);
    }
    for (const kernel of ['floyd', 'jarvis', 'atkinson']) for (const [label, opts] of [modes[0], modes[2]]) {
      const r = await frame(e, W, H, COLOR_PATTERN, (g, src) => P.errorDiffuse(g, src, { kernel, mono: 0, levels: 3, ...opts }), { names: ['errorDiffuse-tone', 'errorDiffuse-levels'] });
      const d = mismatches(levelsOf(r['errorDiffuse-levels'], 3, 3), P.errorDiffuseCPU(tonesOf(r['errorDiffuse-tone'], 3), W, H, { kernel, levels: 3, channels: 3, ...opts }));
      assert(d === 0, `colour ${kernel} ${label}: ${d} channel values differ from the CPU reference`);
    }
  },

  async 'print: a 25 % grey dithers to 25 % ± 1 % ink for every kernel and screen (Atkinson compensated; authentic Atkinson on its own curve), in linear and sRGB space'() {
    const W = 128, H = 128, e = await engine(W, H);
    const screens = [...KERNELS, ...P.THRESHOLD_KERNELS];
    for (const kernel of screens) for (const [space, value] of [['linear', '0.75'], ['srgb', 'pow((0.75 + 0.055) / 1.055, 2.4)']]) {
      const comp = kernel === 'atkinson' ? { compensate: 1 } : {};
      const r = await frame(e, W, H, `return vec4f(vec3f(${value}), 1.0);`, (g, src) => P.errorDiffuse(g, src, { kernel, space, ...comp }));
      const ink = inkIn(r.out);
      assert(Math.abs(ink - 0.25) <= 0.01, `${kernel}${comp.compensate ? ' (compensated)' : ''} ${space}: ${(ink * 100).toFixed(2)} % ink, expected 25 ± 1 %`);
    }
    const a = inkIn((await frame(e, W, H, 'return vec4f(vec3f(0.75), 1.0);', (g, src) => P.errorDiffuse(g, src, { kernel: 'atkinson', space: 'linear' }))).out);
    assert(Math.abs(a - 0.177) <= 0.01, `authentic Atkinson at 75 % grey: ${(a * 100).toFixed(2)} % ink, its S-curve gives 17.7 %`);
  },

  async 'print: 1-bit output holds exactly the two colours; same seed and frame → identical; a still image does not boil across frames'() {
    const W = 96, H = 64, e = await engine(W, H);
    const ink = [0.02, 0.03, 0.05], paper = [0.9, 0.85, 0.7];
    for (const kernel of [...KERNELS, ...P.THRESHOLD_KERNELS]) for (const tile of [0, 16]) {
      const run = (frameNo) => frame(e, W, H, PATTERN, (g, src) => P.errorDiffuse(g, src, { kernel, ink, paper, tile, scale: 2 }), { frameNo });
      const a = (await run(5)).out, b = (await run(5)).out, c = (await run(6)).out;
      let other = 0;
      for (let i = 0; i < W * H; i++) {
        const px = [a.data[i * 4], a.data[i * 4 + 1], a.data[i * 4 + 2]];
        const isInk = px.every((v, k) => Math.abs(v - ink[k]) < 2e-3), isPaper = px.every((v, k) => Math.abs(v - paper[k]) < 2e-3);
        if (!isInk && !isPaper) other++;
      }
      assert(other === 0, `${kernel} tile ${tile}: ${other} pixels are neither ink nor paper`);
      assert(mismatches(a.data, b.data) === 0, `${kernel} tile ${tile}: the same frame rendered twice differs`);
      assert(mismatches(a.data, c.data) === 0, `${kernel} tile ${tile}: a still image changed between frames 5 and 6 (boiling)`);
    }
    const r1 = (await frame(e, W, H, PATTERN, (g, src) => P.errorDiffuse(g, src, { kernel: 'random', animate: 1 }), { frameNo: 1 })).out;
    const r2 = (await frame(e, W, H, PATTERN, (g, src) => P.errorDiffuse(g, src, { kernel: 'random', animate: 1 }), { frameNo: 2 })).out;
    assert(mismatches(r1.data, r2.data) > W * H * 0.05, 'animate: 1 makes the random screen move from frame to frame');
  },

  async 'print: tiles keep still parts still (a change re-dithers only its own tiles); one error field re-flows everything after it'() {
    const W = 96, H = 96, e = await engine(W, H);
    const src = 'let p = i.pos.xy; var v = 0.2 + 0.6 * p.x / 96.0; if (U.k > 0.5 && p.x < 32.0 && p.y < 32.0) { v = 0.9; } return vec4f(vec3f(v), 1.0);';
    const outside = (a, b) => { let d = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x >= 32 || y >= 32) && a.data[(y * W + x) * 4] !== b.data[(y * W + x) * 4]) d++; return d; };
    const tiled = await Promise.all([0, 1].map((k) => frame(e, W, H, src, (g, s) => P.errorDiffuse(g, s, { kernel: 'jarvis', tile: 32 }), { k })));
    assert(outside(tiled[0].out, tiled[1].out) === 0, `tiles: ${outside(tiled[0].out, tiled[1].out)} pixels outside the changed tile moved`);
    const whole = await Promise.all([0, 1].map((k) => frame(e, W, H, src, (g, s) => P.errorDiffuse(g, s, { kernel: 'jarvis' }), { k })));
    assert(outside(whole[0].out, whole[1].out) > 100, 'one error field: the change should re-flow into the rest of the frame');
  },

  async 'print: hatch coverage rises monotonically with darkness and tracks it, and the line spacing measures as asked'() {
    const W = 256, H = 64, e = await engine(W, H);
    // 8 vertical bands of tone 1 - (b + 0.5) / 8 (darkness rising to the right), linear space
    const bands = 'let b = floor(i.pos.x / 32.0); return vec4f(vec3f(1.0 - (b + 0.5) / 8.0), 1.0);';
    for (const angles of [[45], [45, -45], [30, -30, 90]]) {
      const r = await frame(e, W, H, bands, (g, s) => P.hatch(g, s, { angles, spacing: 6, space: 'linear' }));
      const cov = Array.from({ length: 8 }, (_, b) => meanInk(r.out, b * 32 + 4, 4, b * 32 + 28, 60));
      for (let b = 1; b < 8; b++) assert(cov[b] > cov[b - 1], `${angles.length} families: band ${b} ink ${cov[b].toFixed(3)} should exceed band ${b - 1} ${cov[b - 1].toFixed(3)}`);
      cov.forEach((c, b) => assert(Math.abs(c - (b + 0.5) / 8) < 0.05, `${angles.length} families: band ${b} ink ${c.toFixed(3)} should be near its darkness ${((b + 0.5) / 8).toFixed(3)}`));
    }
    // spacing: horizontal lines (angle 0) at 50 % darkness; ink along a column has period 7 px
    const H2 = 128, e2 = await engine(64, H2);
    const r = await frame(e2, 64, H2, 'return vec4f(vec3f(0.5), 1.0);', (g, s) => P.hatch(g, s, { angles: [0], spacing: 7, space: 'linear' }));
    const col = Array.from({ length: H2 }, (_, y) => 1 - r.out.data[(y * 64 + 32) * 4]);
    const m = col.reduce((a, b) => a + b, 0) / H2;
    const ac = (lag) => { let s = 0; for (let y = 0; y + lag < H2; y++) s += (col[y] - m) * (col[y + lag] - m); return s / (H2 - lag); };
    let best = 0, bestLag = 0; for (let lag = 3; lag <= 20; lag++) { const v = ac(lag); if (v > best) { best = v; bestLag = lag; } }
    assert(bestLag === 7, `the strongest repeat along a column should be 7 px, got ${bestLag}`);
    let crossings = 0; for (let y = 1; y < H2; y++) if ((col[y] >= 0.5) !== (col[y - 1] >= 0.5)) crossings++;
    assert(Math.abs(crossings / 2 - H2 / 7) <= 1.5, `${crossings / 2} lines in ${H2} px, expected ${(H2 / 7).toFixed(1)}`);
  },

  async 'print: stipple dot count tracks tone (blue-noise layout), more ink where darker, and dots stay put across frames'() {
    const W = 240, H = 240, e = await engine(W, H);
    const counts = [];
    for (const d of [0.2, 0.4, 0.8]) {
      const r = await frame(e, W, H, `return vec4f(vec3f(${1 - d}), 1.0);`, (g, s) => P.stipple(g, s, { spacing: 8, size: 1.6, minSize: 1.6, jitter: 0.5, space: 'linear', grow: 1000 }));
      // count dots: connected components of ink in the interior
      const ink = (x, y) => r.out.data[(y * W + x) * 4] < 0.5;
      const seen = new Uint8Array(W * H); let n = 0;
      for (let y = 8; y < H - 8; y++) for (let x = 8; x < W - 8; x++) {
        if (!ink(x, y) || seen[y * W + x]) continue;
        n++; const st = [[x, y]]; seen[y * W + x] = 1;
        while (st.length) { const [cx, cy] = st.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = cx + dx, ny = cy + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H && !seen[ny * W + nx] && ink(nx, ny)) { seen[ny * W + nx] = 1; st.push([nx, ny]); } } }
      }
      counts.push(n);
    }
    const cells = ((W - 16) / 8) ** 2;
    [0.2, 0.4, 0.8].forEach((d, k) => assert(Math.abs(counts[k] / cells - d) < 0.06, `darkness ${d}: ${counts[k]} dots in ${cells} cells (${(counts[k] / cells).toFixed(3)}), expected ≈ ${d}`));
    // with growing dots the mean ink rises with darkness, and a still image keeps every dot where it was
    const inkAt = async (d, frameNo = 0) => (await frame(e, W, H, `return vec4f(vec3f(${1 - d}), 1.0);`, (g, s) => P.stipple(g, s, { spacing: 7, space: 'linear' }), { frameNo })).out;
    const m = [];
    for (const d of [0.1, 0.3, 0.5, 0.7, 0.9]) m.push(meanInk(await inkAt(d)));
    for (let k = 1; k < m.length; k++) assert(m[k] > m[k - 1], `stipple ink should rise with darkness: ${m.map((v) => v.toFixed(3))}`);
    assert(mismatches((await inkAt(0.5, 3)).data, (await inkAt(0.5, 4)).data) === 0, 'frames 3 and 4 of a still image are identical');
  },

  async 'print: collage — a cut rect covers exactly its rect, a torn mask stays inside its rect ± its raggedness, the shadow lands at its offset'() {
    const W = 160, H = 120, e = await engine(W, H);
    const red = 'return vec4f(0.8, 0.05, 0.05, 1.0);';
    const board = (layers) => (g, s) => P.collage(g, s, { background: [1, 1, 1], layers: layers(s) });
    const isLayer = (rb, x, y) => { const c = at(rb, x, y); return c[0] > 0.5 && c[1] < 0.5; };
    // a square cut (skew 0, no white edge): inside ≥ 1 px from the edge covered, outside ≥ 1 px uncovered
    const R = [40, 30, 70, 50];
    const sq = (await frame(e, W, H, red, board((s) => [{ src: s, rect: R, edge: { skew: 0, white: 0, rough: 0 } }]))).out;
    let wrongIn = 0, wrongOut = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      const inside = px > R[0] + 1 && px < R[0] + R[2] - 1 && py > R[1] + 1 && py < R[1] + R[3] - 1;
      const outside = px < R[0] - 1 || px > R[0] + R[2] + 1 || py < R[1] - 1 || py > R[1] + R[3] + 1;
      if (inside && !isLayer(sq, x, y)) wrongIn++;
      if (outside && isLayer(sq, x, y)) wrongOut++;
    }
    assert(wrongIn === 0 && wrongOut === 0, `square cut: ${wrongIn} pixels inside uncovered, ${wrongOut} outside covered`);
    // the default cut: edges tilted ≤ 0.35°, so within ±(half size · tan 0.35° + 1.5) px of the rect
    const cut = (await frame(e, W, H, red, board((s) => [{ src: s, rect: R }]))).out;
    const tol = R[2] / 2 * Math.tan(0.35 * Math.PI / 180) + 1.5;
    let bad = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      if (px > R[0] + tol && px < R[0] + R[2] - tol && py > R[1] + tol && py < R[1] + R[3] - tol && !isLayer(cut, x, y)) bad++;
      if ((px < R[0] - tol || px > R[0] + R[2] + tol || py < R[1] - tol || py > R[1] + R[3] + tol) && isLayer(cut, x, y)) bad++;
    }
    assert(bad === 0, `default cut: ${bad} pixels beyond its ±${tol.toFixed(2)} px tolerance`);
    // torn, rough 6: never beyond the rect ± (6 + skew + 1.5) px, and ragged (the covered width varies row to row)
    const torn = (await frame(e, W, H, red, board((s) => [{ src: s, rect: R, mask: 'torn', edge: { rough: 6, white: 0 } }]))).out;
    const tt = 6 + R[2] / 2 * Math.tan(1.2 * Math.PI / 180) + 1.5;
    let outsideTorn = 0, innerHoles = 0; const widths = [];
    for (let y = 0; y < H; y++) {
      let w = 0;
      for (let x = 0; x < W; x++) {
        const px = x + 0.5, py = y + 0.5, c = isLayer(torn, x, y);
        if (c) w++;
        if (c && (px < R[0] - tt || px > R[0] + R[2] + tt || py < R[1] - tt || py > R[1] + R[3] + tt)) outsideTorn++;
        if (!c && px > R[0] + tt && px < R[0] + R[2] - tt && py > R[1] + tt && py < R[1] + R[3] - tt) innerHoles++;
      }
      if (y > R[1] + tt && y < R[1] + R[3] - tt) widths.push(w);
    }
    const mw = widths.reduce((a, b) => a + b, 0) / widths.length, sd = Math.sqrt(widths.reduce((a, b) => a + (b - mw) ** 2, 0) / widths.length);
    assert(outsideTorn === 0 && innerHoles === 0, `torn: ${outsideTorn} covered pixels beyond rect ± ${tt.toFixed(1)}, ${innerHoles} holes inside`);
    assert(sd > 1, `torn edges should be ragged: row widths vary by ${sd.toFixed(2)} px (expected > 1)`);
    // shadow: offset [7, 9], blur 0, opacity 0.5 → a band darkened to 0.5 right of and below the layer, nothing above or left
    const sh = (await frame(e, W, H, red, board((s) => [{ src: s, rect: R, edge: { skew: 0, white: 0, rough: 0 }, shadow: { offset: [7, 9], blur: 0, opacity: 0.5 } }]))).out;
    const right = at(sh, R[0] + R[2] + 3, R[1] + 30), below = at(sh, R[0] + 30, R[1] + R[3] + 5), aboveRight = at(sh, R[0] + R[2] + 3, R[1] + 4), left = at(sh, R[0] - 3, R[1] + 30);
    assert(Math.abs(right[1] - 0.5) < 0.02 && Math.abs(below[1] - 0.5) < 0.02, `the shadow darkens the board to 0.5 right (${right[1].toFixed(3)}) and below (${below[1].toFixed(3)})`);
    assert(aboveRight[1] > 0.98 && left[1] > 0.98, `no shadow above its offset (${aboveRight[1].toFixed(3)}) or left of the layer (${left[1].toFixed(3)})`);
    let edgeX = -1; for (let x = R[0] + R[2]; x < W; x++) if (at(sh, x, R[1] + 30)[1] > 0.98) { edgeX = x; break; }
    assert(edgeX === R[0] + R[2] + 7, `the shadow's right edge should sit 7 px beyond the layer's (x ${R[0] + R[2] + 7}), found x ${edgeX}`);
  },

  async 'print: misregister shifts each plate by its px; luma and alpha masks key the layer'() {
    const W = 96, H = 96, e = await engine(W, H);
    const square = 'let p = i.pos.xy; let inside = p.x > 30.0 && p.x < 66.0 && p.y > 30.0 && p.y < 66.0; return vec4f(vec3f(select(0.0, 1.0, inside)), 1.0);';
    const r = (await frame(e, W, H, square, (g, s) => P.misregister(g, s, { r: [3, 0], b: [0, -2] }))).out;
    const firstLit = (c, horizontal) => { for (let k = 0; k < 96; k++) { const v = horizontal ? r.data[(48 * W + k) * 4 + c] : r.data[(k * W + 48) * 4 + c]; if (v > 0.5) return k; } return -1; };
    assert(firstLit(0, true) - firstLit(1, true) === 3, `red plate should start 3 px right of green: red ${firstLit(0, true)}, green ${firstLit(1, true)}`);
    assert(firstLit(2, false) - firstLit(1, false) === -2, `blue plate should start 2 px above green: blue ${firstLit(2, false)}, green ${firstLit(1, false)}`);
    assert(firstLit(1, true) === 30 && firstLit(1, false) === 30, 'green stays in register');
    // luma key: the dark half of a gradient is kept, the light half is board
    const grad = 'return vec4f(vec3f(i.uv.x), 1.0);';
    const k = (await frame(e, W, H, grad, (g, s) => P.collage(g, s, { background: [1, 0, 0], layers: [{ src: s, rect: [0, 0, 1, 1], mask: 'luma', key: { level: 0.5, soft: 0.02 } }] }))).out;
    const kept = at(k, 5, 48), dropped = at(k, 85, 48);
    assert(Math.abs(kept[0] - kept[1]) < 0.01 && kept[1] < 0.1, `luma key keeps the dark side as the layer's grey (${kept.map((v) => v.toFixed(3))})`);
    assert(dropped[1] < 0.02 && dropped[0] > 0.98, `and drops the light side to the red board (${dropped.map((v) => v.toFixed(3))})`);
  },

  async 'print: collage takes text as a source (colours as #hex or as a document\'s linear arrays), cuts rounded labels; the image system draws a scan as the backdrop'() {
    const W = 200, H = 120, e = await engine(W, H);
    const layers = (color, bg) => [
      { src: { text: 'INK', font: '900 80px Impact, "Arial Black", sans-serif', color, padding: 4 }, rect: [20, 10, 100, 0] },
      { src: { text: '', background: bg, width: 8, height: 8 }, mask: 'none', rect: [130, 60, 60, 40], edge: { radius: 12 } },
    ];
    for (const [color, bg] of [['#000000', '#cc1010'], [[0, 0, 0], [0.6, 0.005, 0.005]]]) {
      const r = (await frame(e, W, H, 'return vec4f(1.0);', (g, s) => P.collage(g, s, { background: [1, 1, 1], layers: layers(color, bg) }))).out;
      let inside = 0, outside = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const c = at(r, x, y), dark = c[0] < 0.3 && c[1] < 0.3;
        // the text rect is x 20..120 from y 10 down (its height follows the text's aspect)
        if (dark && x >= 18 && x < 122 && y >= 8) inside++; else if (dark && !(x >= 128 && y >= 58)) outside++;
      }
      assert(inside > 400 && outside === 0, `text "${JSON.stringify(color)}": ${inside} dark pixels inside its rect (expected > 400), ${outside} outside`);
      const mid = at(r, 160, 80), corner = at(r, 131, 61), side = at(r, 131, 80);
      assert(mid[0] > 0.5 && mid[1] < 0.1, `label colour at its centre (${mid.map((v) => v.toFixed(2))})`);
      assert(corner[1] > 0.9 && side[0] > 0.5 && side[1] < 0.1, `rounded: the corner is board (${corner.map((v) => v.toFixed(2))}), the middle of the side is label (${side.map((v) => v.toFixed(2))})`);
    }
    // the image system: a 2 × 1 black | white scan stretched over the frame as the backdrop
    const c = document.createElement('canvas'); c.width = 2; c.height = 1;
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1, 1); x.fillStyle = '#fff'; x.fillRect(1, 0, 1, 1);
    const url = URL.createObjectURL(await new Promise((ok) => c.toBlob(ok, 'image/png')));
    const tex = await I.loadImage(e, url);
    const sys = I.imageSystem({ engine: e }, { src: tex, fit: 'stretch', filter: 'nearest' }, { name: 'scan' });
    const g = e.beginFrame({ frame: 0, time: 0 });
    const target = g.texture('hdr');
    sys.render(g, { target, load: 'clear', clear: { r: 0.5, g: 0.5, b: 0.5, a: 1 }, ref: () => null });
    g.pin(target); const rb = e.readback(target, { raw: true }); e.endFrame(g); await e.shaders.check();
    const d = await rb;
    assert(at(d, 40, 60)[0] < 0.01 && at(d, 160, 60)[0] > 0.99, `backdrop: left ${at(d, 40, 60)[0].toFixed(3)} (black), right ${at(d, 160, 60)[0].toFixed(3)} (white)`);
    URL.revokeObjectURL(url);
  },

  async 'print: loadImage round-trips a generated PNG with sRGB decoding checked numerically; imagePass fits it; a 404 names the URL'() {
    const e = await engine(64, 64);
    const c = document.createElement('canvas'); c.width = 4; c.height = 2;
    const x = c.getContext('2d'); const img = x.createImageData(4, 2);
    const bytes = [0, 64, 128, 255, 10, 100, 200, 250];
    for (let i = 0; i < 8; i++) { img.data[i * 4] = bytes[i]; img.data[i * 4 + 1] = 255 - bytes[i]; img.data[i * 4 + 2] = bytes[i]; img.data[i * 4 + 3] = 255; }
    x.putImageData(img, 0, 0);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    const url = URL.createObjectURL(blob);
    const dec = (b) => { const s = b / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    let worst = 0;
    for (const srgb of [true, false]) {
      const tex = await I.loadImage(e, url, { srgb });
      assert(tex.width === 4 && tex.height === 2 && tex.format === (srgb ? 'rgba8unorm-srgb' : 'rgba8unorm'), `size and format, got ${tex.width}×${tex.height} ${tex.format}`);
      assert(tex.colorSpace === (srgb ? 'srgb' : 'linear'), 'colorSpace recorded');
      const g = e.beginFrame({ frame: 0, time: 0 });
      const out = g.texture('read', { format: 'rgba32float', width: 4, height: 2 });
      screenPass(g, { name: 'read', out, inputs: { img: tex }, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureLoad(img, vec2i(i.pos.xy), 0); }' });
      g.pin(out); const rb = e.readback(out, { raw: true }); const raw = e.readback(tex); e.endFrame(g); await e.shaders.check();
      const d = (await rb).data, stored = (await raw).data;
      for (let i = 0; i < 8; i++) {
        // the file's bytes land in the texture unchanged: no colour-profile conversion, no premultiplication
        assert(stored[i * 4] === bytes[i] && stored[i * 4 + 1] === 255 - bytes[i] && stored[i * 4 + 3] === 255, `srgb ${srgb}, texel ${i}: stored bytes ${Array.from(stored.slice(i * 4, i * 4 + 4))}, expected ${bytes[i]}, ${255 - bytes[i]}, ${bytes[i]}, 255`);
        // and sampling decodes them: the sRGB curve (within the GPU's sRGB-to-linear precision) or the raw value
        const want = srgb ? dec(bytes[i]) : bytes[i] / 255, wantG = srgb ? dec(255 - bytes[i]) : (255 - bytes[i]) / 255;
        const err = Math.max(Math.abs(d[i * 4] - want), Math.abs(d[i * 4 + 1] - wantG));
        if (srgb) worst = Math.max(worst, err);
        assert(err < (srgb ? 4e-3 : 1e-6), `srgb ${srgb}, texel ${i}: byte ${bytes[i]} → ${d[i * 4].toFixed(5)}, expected ${want.toFixed(5)}`);
      }
      tex.destroy();
    }
    console.log(`[print] sRGB decode: worst deviation from the exact curve over 16 values ${worst.toExponential(2)}`);
    // imagePass: a 4×2 image covering a 64×64 frame shows its middle half (cover crops the sides)
    const tex = await I.loadImage(e, url);
    const g = e.beginFrame({ frame: 0, time: 0 });
    const h = I.imagePass(g, tex, { fit: 'cover', filter: 'nearest' }); g.pin(h); const rb = e.readback(h, { raw: true }); e.endFrame(g); await e.shaders.check();
    const d = (await rb).data, left = d[(10 * 64 + 1) * 4], right = d[(10 * 64 + 62) * 4];
    assert(Math.abs(left - dec(64)) < 3e-3 && Math.abs(right - dec(128)) < 3e-3, `cover shows texels 1..2 of the top row: left ${left.toFixed(4)} (want ${dec(64).toFixed(4)}), right ${right.toFixed(4)} (want ${dec(128).toFixed(4)})`);
    URL.revokeObjectURL(url);
    let msg = '';
    try { await I.loadImage(e, '/collection/no-such-dir/missing-scan.png'); } catch (err) { msg = err.message; }
    assert(/missing-scan\.png/.test(msg) && /404/.test(msg), `a missing file should name the URL and the status, got: ${msg}`);
    try { await I.loadImage(e, '/package.json'); msg = ''; } catch (err) { msg = err.message; }
    assert(/package\.json/.test(msg) && /did not decode/.test(msg), `a non-image should say it did not decode, got: ${msg}`);
    const refs = I.resolveImageRefs({ post: [['collage', { layers: [{ src: '@scan', rect: [0, 0, 1, 1] }] }]] }, { scan: tex });
    assert(refs.post[0][1].layers[0].src === tex, '"@scan" resolves to the texture');
  },

  async 'print: object-space stipple stays attached to a rotating object across two frames; screen-space stipple stays on the screen'() {
    const S = 160, e = await engine(S, S);
    const { Mesh, primitives, Camera, InstanceBuffer, mat4, quat } = await import('../../lib/engine/index.js');
    const { litPipeline } = await import('../../lib/engine/shading.js');
    const mesh = new Mesh(e, { label: 'plane', ...primitives.plane(2.4, 2.4) });
    const cam = new Camera({ fov: 40 }); cam.lookAt([0, 0, 4.2], [0, 0, 0]);
    const inst = new InstanceBuffer(e, 1);
    // the plane (normal +Y) turned to face the camera (+Z), then spun about the view axis
    const pose = (deg) => { const q = quat.create(), q1 = quat.fromAxisAngle(quat.create(), [1, 0, 0], Math.PI / 2), q2 = quat.fromAxisAngle(quat.create(), [0, 0, 1], deg * Math.PI / 180); quat.multiply(q, q2, q1); inst.set(0, mat4.compose(mat4.create(), [0, 0, 0], q, [1, 1, 1]), [1, 1, 1, 1]); inst.upload(); };
    const material = { albedo: [0, 0, 0], emissive: [0.3, 0.3, 0.3], roughness: 1 };
    const obj = P.printLit(e, { style: 'stipple', cell: 0.12, size: 0.55, minSize: 0.55, material, lights: [], ink: [0, 0, 0], paper: [1, 1, 1] });
    const flat = litPipeline(e, { material, lights: [] });
    const render = async (deg, screen) => {
      pose(deg);
      const g = e.beginFrame({ frame: 0, time: 0 }, cam);
      const hdr = g.texture('hdr');
      g.pass('scene', { color: [{ handle: hdr, clear: { r: 1, g: 1, b: 1, a: 1 } }], depth: { handle: g.depthTexture('z') } }, (pass) => (screen ? flat : obj).draw(pass, mesh, inst));
      const out = screen ? P.stipple(g, hdr, { spacing: 6, size: 3, minSize: 3 }) : hdr;
      g.pin(out); const rb = e.readback(out, { raw: true }); e.endFrame(g); await e.shaders.check();
      const d = (await rb).data, ink = new Uint8Array(S * S); for (let i = 0; i < S * S; i++) ink[i] = d[i * 4] < 0.5 ? 1 : 0; return ink;
    };
    // agreement inside a disc (well inside the plane): b sampled at the point a's pixel rotated by `deg` about the centre
    const agree = (a, b, deg) => {
      const c = S / 2, r = S * 0.22, t = deg * Math.PI / 180; let same = 0, n = 0;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - c, dy = y + 0.5 - c; if (dx * dx + dy * dy > r * r) continue;
        const bx = Math.floor(c + dx * Math.cos(t) - dy * Math.sin(t)), by = Math.floor(c + dx * Math.sin(t) + dy * Math.cos(t));
        n++; if (a[y * S + x] === b[by * S + bx]) same++;
      }
      return same / n;
    };
    const o0 = await render(0, false), o1 = await render(25, false);
    const ink0 = o0.reduce((a, b) => a + b, 0) / (S * S);
    assert(ink0 > 0.08, `the plane should carry dots (ink share ${ink0.toFixed(3)})`);
    const objFollow = Math.max(agree(o0, o1, 25), agree(o0, o1, -25)), objStay = agree(o0, o1, 0);
    assert(objFollow > 0.9, `object-space dots should turn with the plane: ${(objFollow * 100).toFixed(1)} % agree after undoing the rotation`);
    assert(objStay < 0.8, `object-space dots should not stay on the screen: ${(objStay * 100).toFixed(1)} % agree without undoing it`);
    const s0 = await render(0, true), s1 = await render(25, true);
    const scrStay = agree(s0, s1, 0), scrFollow = Math.max(agree(s0, s1, 25), agree(s0, s1, -25));
    assert(scrStay > 0.99, `screen-space dots stay on the screen: ${(scrStay * 100).toFixed(1)} % identical`);
    assert(scrFollow < 0.8, `screen-space dots do not turn with the plane: ${(scrFollow * 100).toFixed(1)} % agree after undoing the rotation`);
    // the hatch and outline styles build and draw
    for (const style of ['hatch', 'outline']) {
      const p = P.printLit(e, { style, material: { albedo: [0.5, 0.5, 0.5] }, spacing: 0.08, outline: 0.03 });
      pose(10); const g = e.beginFrame({ frame: 0, time: 0 }, cam); const hdr = g.texture('hdr');
      g.pass('scene', { color: [{ handle: hdr, clear: { r: 1, g: 1, b: 1, a: 1 } }], depth: { handle: g.depthTexture('z') } }, (pass) => p.draw(pass, mesh, inst));
      g.pin(hdr); const rb = e.readback(hdr, { raw: true }); e.endFrame(g); await e.shaders.check(); await rb;
    }
  },

  async 'print: <pattern> on the GPU equals the JS twin bit for bit for every exact pattern at five tones; grain and cloud print their tone'() {
    const names = PT.PATTERN_NAMES, T = 64, W = T * names.length, H = T, e = await engine(W, H);
    for (const tone of [0.2, 0.37, 0.5, 0.63, 0.81]) {
      const g = e.beginFrame({ frame: 0, time: 0, seed: 1 });
      const out = g.texture('patterns', { format: 'rgba16float', width: W, height: H });
      screenPass(g, { name: 'patterns', out, params: { tone }, extra: '#include <pattern>',
        fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let id = u32(i.pos.x / ${T}.0);
  let cell = floor(vec2f(i.pos.x - f32(id) * ${T}.0, i.pos.y));
  return vec4f(vec3f(pattern(id, cell, U.tone, vec2f((cell.x + 0.5) / ${T}.0, 0.5))), 1.0);
}` });
      g.pin(out); const rb = e.readback(out, { raw: true }); e.endFrame(g); await e.shaders.check();
      const d = await rb;
      names.forEach((name, id) => {
        let bad = 0, sum = 0;
        for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
          const v = d.data[(y * W + id * T + x) * 4]; sum += v;
          if (name !== 'grain' && name !== 'cloud' && Math.abs(v - PT.patternBit(name, x, y, tone, (x + 0.5) / T)) > 1e-3) bad++;
        }
        assert(bad <= (name === 'gradient' ? 2 : 0), `${name} at tone ${tone}: ${bad} of ${T * T} bits differ from the JS twin`);
        const share = sum / (T * T);
        if (name === 'grain') assert(Math.abs(share - tone) < 0.03, `grain at tone ${tone}: ink share ${share.toFixed(3)}`);
        if (name === 'cloud') assert(Math.abs(share - tone) < 0.2, `cloud at tone ${tone}: ink share ${share.toFixed(3)}`);
        if (['bayer', 'bayer4', 'rules45', 'dots', 'gradient'].includes(name) && tone === 0.5) assert(Math.abs(share - PT.patternShare(name, 0.5)) < 0.01, `${name}: share ${share.toFixed(3)} vs ${PT.patternShare(name, 0.5).toFixed(3)}`);
      });
    }
    let msg = ''; try { PT.patternId('zigzag'); } catch (err) { msg = err.message; }
    assert(/zigzag/.test(msg) && /checker/.test(msg), `an unknown pattern names itself and the known ones: ${msg}`);
  },

  async 'print: copyGeneration keeps a 50 % field at 50 % in either tone space (threshold at the coverage midpoint), drops a light field toward paper, prints two colours, streaks run down the page, generations merge blobs'() {
    const W = 192, H = 192, e = await engine(W, H);
    const ink = [0.02, 0.2, 0.7], paper = [0.95, 0.96, 0.97];
    const field = (lin) => `return vec4f(vec3f(${lin}), 1.0);`;
    const share = (rb) => { let s = 0; for (let i = 0; i < W * H; i++) s += Math.abs(rb.data[i * 4 + 2] - ink[2]) < Math.abs(rb.data[i * 4 + 2] - paper[2]) ? 1 : 0; return s / (W * H); };
    const base = { cell: 4, soften: 2, streaks: 0, speckle: 0, rough: 0, edge: 0, ink, paper, seed: 3 };
    for (const [space, value] of [['linear', '0.5'], ['srgb', `${srgbToLinear(0.5)}`]]) {
      for (const screen of ['random', 'bluenoise', 'floyd']) {
        const r = (await frame(e, W, H, field(value), (g, s) => P.copyGeneration(g, s, { ...base, screen, space }))).out;
        const sh = share(r);
        assert(Math.abs(sh - 0.5) < 0.04, `${screen} ${space}: a 50 % field printed ${(sh * 100).toFixed(1)} % toner, expected 50 ± 4 %`);
      }
    }
    // exactly two colours with hard edges; the same frame twice is identical
    const a = (await frame(e, W, H, field('0.5'), (g, s) => P.copyGeneration(g, s, { ...base, space: 'linear' }))).out;
    const b = (await frame(e, W, H, field('0.5'), (g, s) => P.copyGeneration(g, s, { ...base, space: 'linear' }))).out;
    let other = 0; for (let i = 0; i < W * H; i++) { const c = [a.data[i * 4], a.data[i * 4 + 1], a.data[i * 4 + 2]]; if (!c.every((v, k) => Math.abs(v - ink[k]) < 2e-3) && !c.every((v, k) => Math.abs(v - paper[k]) < 2e-3)) other++; }
    assert(other === 0, `edge 0: ${other} pixels are neither ink nor paper`);
    assert(mismatches(a.data, b.data) === 0, 'the same frame rendered twice differs');
    // a light field (25 % darkness) loses most of its isolated dots: the copy pushes tones to the ends
    const light = share((await frame(e, W, H, field('0.75'), (g, s) => P.copyGeneration(g, s, { ...base, space: 'linear' }))).out);
    assert(light < 0.2, `a 25 % field after one generation: ${(light * 100).toFixed(1)} % toner, expected under 20 %`);
    // streaks: toner varies column to column far more than row to row
    const st = (await frame(e, W, H, field('0.5'), (g, s) => P.copyGeneration(g, s, { ...base, space: 'linear', streaks: 1 }))).out;
    const toner = (rb, x, y) => rb.data[(y * W + x) * 4 + 2] < (ink[2] + paper[2]) / 2;   // the blue channel tells ink from paper
    const colShare = (x) => { let s = 0; for (let y = 0; y < H; y++) s += toner(st, x, y) ? 1 : 0; return s / H; };
    const rowShare = (y) => { let s = 0; for (let x = 0; x < W; x++) s += toner(st, x, y) ? 1 : 0; return s / W; };
    const variance = (f, n) => { const v = Array.from({ length: n }, (_, k) => f(k)); const m = v.reduce((p, q) => p + q, 0) / n; return v.reduce((p, q) => p + (q - m) ** 2, 0) / n; };
    const vc = variance(colShare, W), vr = variance(rowShare, H);
    assert(vc > 3 * vr, `streaks run down the page: column variance ${vc.toFixed(4)} should be well above row variance ${vr.toFixed(4)}`);
    // generations: blobs merge and lone dots drop out (fewer, bigger toner blobs)
    const blobs = [];
    for (const generations of [1, 3]) {
      const r = (await frame(e, W, H, field('0.62'), (g, s) => P.copyGeneration(g, s, { ...base, cell: 3, soften: 1.2, space: 'linear', generations }))).out;
      blobs.push(components(W, H, (x, y) => toner(r, x, y)));
    }
    assert(blobs[1] < blobs[0] * 0.8, `3 generations should leave fewer toner blobs than 1: ${blobs.join(' → ')}`);
    let msg = ''; try { await frame(e, W, H, field('0.5'), (g, s) => P.copyGeneration(g, s, { screen: 'stochastic' })); } catch (err) { msg = err.message; }
    assert(/stochastic/.test(msg) && /random/.test(msg), `an unknown screen names the known ones: ${msg}`);
  },

  async 'print: tone spaces — on a linear ramp toner\'s 50 % point sits at linear 0.5 with space linear and at linear 0.214 (sRGB 0.5) with srgb; after a blur a 50 % dither is linear 0.5 = sRGB 0.735'() {
    const W = 256, H = 16, e = await engine(W, H);
    const ramp = 'return vec4f(vec3f((i.pos.x) / 256.0), 1.0);';
    const edgeX = (rb) => { for (let x = 0; x < W; x++) if (rb.data[(8 * W + x) * 4] > 0.5) return x; return -1; };
    const tn = { contrast: 1, speckle: 0, soft: 0.002, ink: [0, 0, 0], paper: [1, 1, 1] };
    const lin = edgeX((await frame(e, W, H, ramp, (g, s) => P.toner(g, s, { ...tn, level: 0.5, space: 'linear' }))).out);
    const srgb = edgeX((await frame(e, W, H, ramp, (g, s) => P.toner(g, s, { ...tn, level: 0.5 }))).out);
    const mid = edgeX((await frame(e, W, H, ramp, (g, s) => P.toner(g, s, { ...tn, level: 0.265 }))).out);
    assert(Math.abs(lin - 128) <= 1, `space linear, level 0.5: paper starts at x ${lin}, expected 128 (linear 0.5)`);
    assert(Math.abs(srgb - 0.214 * 256) <= 1.5, `space srgb, level 0.5: paper starts at x ${srgb}, expected ${(0.214 * 256).toFixed(1)} (linear 0.214)`);
    assert(Math.abs(mid - 128) <= 1.5, `space srgb, level 0.265: paper starts at x ${mid}, expected 128 (the linear midpoint)`);
    // a 1-bit checker blurred: linear 0.5 everywhere, which is sRGB 0.735
    const S2 = 64, e2 = await engine(S2, S2);
    const r = (await frame(e2, S2, S2, 'let q = floor(i.pos.xy); return vec4f(vec3f((q.x + q.y) % 2.0), 1.0);', (g, s) => blur(g, s, { radius: 2 }))).out;
    const v = r.data[(32 * S2 + 32) * 4], enc = 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    assert(Math.abs(v - 0.5) < 0.01 && Math.abs(enc - 0.735) < 0.01, `a blurred 50 % checker: linear ${v.toFixed(3)}, sRGB ${enc.toFixed(3)}`);
  },

  async 'print: collage fill — a screen-tone sheet prints its pattern bit for bit, a stencil leaves the board under its paper bits, tone "src" screens a photo, fill over an image keeps the image under the marks'() {
    const W = 160, H = 96, e = await engine(W, H);
    const sheet = { rect: [16, 16, 64, 64], mask: 'none', fill: { pattern: 'dots', scale: 2, tone: 0.2, ink: [0, 0, 0], paper: [1, 1, 1] } };
    const r = (await frame(e, W, H, 'return vec4f(1.0);', (g, s) => P.collage(g, s, { background: [1, 0, 0], layers: [sheet, { ...sheet, rect: [88, 16, 64, 64], fill: { ...sheet.fill, stencil: 1 } }] }))).out;
    let bad = 0, stencilBad = 0;
    for (let y = 18; y < 78; y++) for (let x = 18; x < 78; x++) {
      const bit = PT.patternBit('dots', Math.floor((x + 0.5 - 48) / 2), Math.floor((y + 0.5 - 48) / 2), 0.2);
      const c = at(r, x, y), want = bit ? [0, 0, 0] : [1, 1, 1];
      if (c.some((v, k) => Math.abs(v - want[k]) > 0.02)) bad++;
      const c2 = at(r, x + 72, y), want2 = bit ? [0, 0, 0] : [1, 0, 0];
      if (c2.some((v, k) => Math.abs(v - want2[k]) > 0.02)) stencilBad++;
    }
    assert(bad === 0, `the dot sheet: ${bad} pixels differ from the pattern's bits`);
    assert(stencilBad === 0, `the stencil: ${stencilBad} pixels differ (ink bits black, the red board under the rest)`);
    // tone 'src': a light-to-dark photo screened by bayer prints more ink where it is darker
    const grad = 'return vec4f(vec3f(1.0 - i.uv.x), 1.0);';
    const t = (await frame(e, W, H, grad, (g, s) => P.collage(g, s, { background: [1, 1, 1], layers: [{ src: s, rect: [0, 0, 1, 1], fit: 'stretch', mask: 'none', fill: { pattern: 'bayer', scale: 1, tone: 'src' } }] }))).out;
    const colInk = (x0) => { let s = 0; for (let y = 8; y < 88; y++) for (let x = x0; x < x0 + 16; x++) s += t.data[(y * W + x) * 4] < 0.5 ? 1 : 0; return s / (80 * 16); };
    const inks = [8, 48, 88, 128].map(colInk);
    for (let k = 1; k < inks.length; k++) assert(inks[k] > inks[k - 1] + 0.1, `screened photo: ink should rise left to right: ${inks.map((v) => v.toFixed(2))}`);
    // fill over an image (tone a number): ink bits in the fill's ink, the image under the paper bits
    const red = 'return vec4f(0.8, 0.05, 0.05, 1.0);';
    const o = (await frame(e, W, H, red, (g, s) => P.collage(g, s, { background: [1, 1, 1], layers: [{ src: s, rect: [16, 16, 64, 64], fit: 'stretch', mask: 'none', fill: { pattern: 'checker', scale: 4, ink: [0, 0, 1] } }] }))).out;
    let blue = 0, redPx = 0;
    for (let y = 20; y < 76; y++) for (let x = 20; x < 76; x++) { const c = at(o, x, y); if (c[2] > 0.9 && c[0] < 0.1) blue++; else if (c[0] > 0.7 && c[2] < 0.1) redPx++; }
    assert(Math.abs(blue / (blue + redPx) - 0.5) < 0.05 && blue + redPx > 56 * 56 * 0.95, `checker over the image: ${blue} blue, ${redPx} red of ${56 * 56}`);
  },

  async 'print: collage text with a measured box — the ink lands on the box within a pixel at any font size; boxFit height keeps the font\'s width'() {
    const W = 240, H = 120, e = await engine(W, H);
    const inkBounds = (rb, x0, y0, x1, y1) => {
      let bx0 = W, by0 = H, bx1 = -1, by1 = -1;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (lumaAt(rb, x, y) < 0.5) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x + 1); by1 = Math.max(by1, y + 1); }
      return [bx0, by0, bx1, by1];
    };
    for (const font of ['700 12px Arial, sans-serif', '700 60px Arial, sans-serif']) {
      const box = [30, 20, 210, 50];
      const r = (await frame(e, W, H, 'return vec4f(1.0);', (g, s) => P.collage(g, s, { background: [1, 1, 1], layers: [{ src: { text: 'TELESCOPE', font, color: '#000000' }, box }] }))).out;
      const b = inkBounds(r, 0, 0, W, H);
      assert(b.every((v, k) => Math.abs(v - box[k]) <= 1), `"${font}": ink box ${JSON.stringify(b)}, measured box ${JSON.stringify(box)}`);
    }
    // boxFit 'height': the cap height fits, the width is the font's own, anchored left
    const box = [20, 70, 230, 100];
    const r = (await frame(e, W, H, 'return vec4f(1.0);', (g, s) => P.collage(g, s, { background: [1, 1, 1], layers: [{ src: { text: 'OF', font: '700 20px Arial, sans-serif', color: '#000000', align: 'left' }, box, boxFit: 'height' }] }))).out;
    const b = inkBounds(r, 0, 60, W, H);
    assert(Math.abs(b[0] - 20) <= 1 && Math.abs(b[1] - 70) <= 1 && Math.abs(b[3] - 100) <= 1, `height fit: ink ${JSON.stringify(b)} should start at x 20 and span y 70..100`);
    assert(b[2] < 120, `height fit keeps the font's width ("OF" at 30 px tall is far narrower than the box): right edge ${b[2]}`);
  },

  async 'print: the image system crops (uv or px) and flips (flip x, y, or a negative width)'() {
    const W = 64, H = 32, e = await engine(W, H);
    // a 4 × 2 image: top row texels 10, 60, 120, 250; bottom row 30, 90, 160, 200 (red channel)
    const c = document.createElement('canvas'); c.width = 4; c.height = 2;
    const x = c.getContext('2d'); const img = x.createImageData(4, 2);
    const vals = [10, 60, 120, 250, 30, 90, 160, 200];
    vals.forEach((v, i) => { img.data[i * 4] = v; img.data[i * 4 + 3] = 255; });
    x.putImageData(img, 0, 0);
    const url = URL.createObjectURL(await new Promise((ok) => c.toBlob(ok, 'image/png')));
    const tex = await I.loadImage(e, url, { srgb: false });
    const run = async (opts) => {
      const g = e.beginFrame({ frame: 0, time: 0 });
      const h = I.imagePass(g, tex, { fit: 'stretch', filter: 'nearest', ...opts }); g.pin(h); const rb = e.readback(h, { raw: true }); e.endFrame(g); await e.shaders.check();
      const d = (await rb).data; return (px, py) => Math.round(d[(py * W + px) * 4] * 255);
    };
    const crop = await run({ crop: [0.5, 0, 1, 0.5] });     // the top right quarter: texels 120 | 250
    assert(crop(5, 16) === 120 && crop(58, 16) === 250, `crop uv: left ${crop(5, 16)} right ${crop(58, 16)}, expected 120 | 250`);
    const px = await run({ crop: [2, 0, 4, 1] });           // the same in the image's pixels
    assert(px(5, 16) === 120 && px(58, 16) === 250, `crop px: left ${px(5, 16)} right ${px(58, 16)}`);
    const fx = await run({ crop: [0.5, 0, 1, 0.5], flip: 'x' });
    assert(fx(5, 16) === 250 && fx(58, 16) === 120, `flip x: left ${fx(5, 16)} right ${fx(58, 16)}, expected 250 | 120`);
    const fy = await run({ flip: 'y' });                     // bottom row on top
    assert(fy(5, 4) === 30 && fy(5, 28) === 10, `flip y: top ${fy(5, 4)} bottom ${fy(5, 28)}, expected 30 | 10`);
    const neg = await run({ rect: [W, 0, -W, H] });         // a negative width: the same place, mirrored
    assert(neg(2, 4) === 250 && neg(61, 4) === 10, `negative width: left ${neg(2, 4)} right ${neg(61, 4)}, expected 250 | 10`);
    URL.revokeObjectURL(url);
  },

  async 'print: the image system turns, scales and moves a layer about an origin, exact for quarter turns; drivers turn it; a layer composites premultiplied'() {
    const W = 48, H = 32, e = await engine(W, H);
    // a layer (premultiplied, as documents keep them) drawn by srcFs, turned into a cleared target; raw floats back
    const run = async (opts, srcFs) => {
      const g = e.beginFrame({ frame: 0, time: 0 });
      const src = g.texture('layer', { format: 'rgba16float', width: W, height: H });
      screenPass(g, { name: 'layer', out: src, fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { ${srcFs} }` });
      const out = g.texture('turned', { format: 'rgba16float', width: W, height: H });
      g.pass('clear', { color: [{ handle: out, clear: { r: 0, g: 0, b: 0, a: 0 } }] }, () => {});
      I.imagePass(g, src, { out, alpha: 'premultiplied', ...opts });
      g.pin(out); const rb = e.readback(out, { raw: true }); e.endFrame(g); await e.shaders.check();
      return rb;
    };
    // every texel its own value (r = x / 64, g = y / 64: exact in half floats); a quarter turn must move texels, not blend them
    const ID = 'return vec4f(floor(i.pos.x) / 64.0, floor(i.pos.y) / 64.0, 0.25, 1.0);';
    for (const t of [{ rotate: 90, origin: [24, 16] }, { rotate: 180, origin: [24.5, 16.5], offset: [3, -2] }, { rotate: 270, origin: [10, 20] },
      { rotate: -90, origin: [24, 16] }, { rotate: 450, origin: [24.5, 16.5], offset: [-5, 1] }, { rotate: 0, origin: [0, 0], offset: [5, 4] }]) {
      const d = await run(t, ID);
      const n = ((Math.round(t.rotate / 90) % 4) + 4) % 4, [cs, sn] = [[1, 0], [0, 1], [-1, 0], [0, -1]][n], off = t.offset ?? [0, 0];
      let bad = 0, shown = 0, first = '';
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const u = x + 0.5 - t.origin[0] - off[0], v = y + 0.5 - t.origin[1] - off[1];
        const tx = Math.floor(t.origin[0] + cs * u + sn * v), ty = Math.floor(t.origin[1] - sn * u + cs * v);   // Rᵀ: the texel this pixel shows
        const inside = tx >= 0 && ty >= 0 && tx < W && ty < H, want = inside ? [tx / 64, ty / 64, 0.25, 1] : [0, 0, 0, 0];
        const got = Array.from(d.data.slice((y * W + x) * 4, (y * W + x) * 4 + 4));
        if (inside) shown++;
        if (got.some((g, i) => g !== want[i])) { bad++; first ||= `(${x}, ${y}) ${got.map(f3)} want ${want.map(f3)}`; }
      }
      assert(bad === 0 && shown > 200, `rotate ${t.rotate} about ${t.origin}${t.offset ? ` offset ${t.offset}` : ''}: ${bad} of ${W * H} pixels are not the exact texel (${shown} shown) ${first}`);
    }
    // a 16 × 16 square turned 30° about another point: its area kept, its centre where the turn puts it
    const BOX = 'let p = i.pos.xy; return select(vec4f(0.0), vec4f(1.0), p.x > 16.0 && p.x < 32.0 && p.y > 8.0 && p.y < 24.0);';
    const moments = (d) => { let m = 0, mx = 0, my = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = d.data[(y * W + x) * 4 + 3]; m += a; mx += a * (x + 0.5); my += a * (y + 0.5); } return [m, mx / m, my / m]; };
    const [m30, cx30, cy30] = moments(await run({ rotate: 30, origin: [16, 12] }, BOX));
    const a30 = Math.PI / 6, wantX = 16 + 8 * Math.cos(a30) - 4 * Math.sin(a30), wantY = 12 + 8 * Math.sin(a30) + 4 * Math.cos(a30);
    assert(Math.abs(m30 - 256) < 2.6 && Math.abs(cx30 - wantX) < 0.05 && Math.abs(cy30 - wantY) < 0.05,
      `rotate 30 about (16, 12): area ${f3(m30)} (256), centre (${f3(cx30)}, ${f3(cy30)}), want (${f3(wantX)}, ${f3(wantY)})`);
    // scale 2 about the centre of an 8 × 8 square: 16 × 16, its edges crossing ½ at x 16 and 32
    const d2 = await run({ scale: 2, origin: [24, 16] }, 'let p = i.pos.xy; return select(vec4f(0.0), vec4f(1.0), p.x > 20.0 && p.x < 28.0 && p.y > 12.0 && p.y < 20.0);');
    const [m2] = moments(d2);
    const row = (x) => d2.data[(16 * W + x) * 4 + 3];
    const cross = (x0) => { for (let x = x0; x < W - 1; x++) if ((row(x) - 0.5) * (row(x + 1) - 0.5) <= 0 && row(x) !== row(x + 1)) return x + 0.5 + (0.5 - row(x)) / (row(x + 1) - row(x)); return NaN; };
    const left = cross(8), right = cross(24);
    assert(Math.abs(m2 - 256) < 5 && Math.abs(left - 16) < 0.1 && Math.abs(right - 32) < 0.1, `scale 2: area ${f3(m2)} (256), edges at x ${f3(left)} and ${f3(right)} (16, 32)`);
    for (const [bad, re] of [[{ rotate: 'x' }, /rotate must be a number/], [{ scale: 0 }, /scale must be a non-zero number/], [{ origin: [1] }, /origin must be \[x, y\]/]]) {
      let threw = null; try { await run(bad, ID); } catch (err) { threw = err; }
      assert(threw && re.test(threw.message), `${JSON.stringify(bad)} should fail with ${re}, got ${threw?.message}`);
    }
    // a document: a half-covered white box in a layer, turned a quarter more every frame by a driver, moved on frame 3
    const { pieceFromDocument } = await import('../../lib/engine/document.js');
    const { runPiece } = await import('../../lib/engine/sketch.js');
    const doc = { name: 'turn-doc', width: 32, height: 32, fps: 10, loop: 4, seed: 1, background: [0, 0, 0], display: { tonemap: 'none', dither: 0 },
      systems: {
        hex: { type: 'shape', into: 'hex', shapes: [{ shape: 'box', rect: [4, 6, 10, 4], fill: [1, 1, 1, 0.5] }] },
        turn: { type: 'image', src: '@hex', rotate: { driver: 'expr', expr: '90 * frame' }, origin: [16, 16], offset: [{ driver: 'expr', expr: 'frame == 3 ? 2 : 0' }, 0] },
      } };
    const api = await runPiece(pieceFromDocument(doc), { canvas: canvas(32, 32), mode: 'capture' });
    for (let f = 0; f < 4; f++) {
      const px = await api.pixels(f);
      const [cs, sn] = [[1, 0], [0, 1], [-1, 0], [0, -1]][f], dx = f === 3 ? 2 : 0;
      let bad = 0, lit = 0;
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const u = x + 0.5 - 16 - dx, v = y + 0.5 - 16, qx = 16 + cs * u + sn * v, qy = 16 - sn * u + cs * v;
        const inside = qx > 4 && qx < 14 && qy > 6 && qy < 10, got = px.data[(y * 32 + x) * 4];
        if (inside) lit++;
        // linear 0.5 over black shows sRGB 188; a layer's colour multiplied by its alpha again would show 137
        if (inside ? Math.abs(got - 188) > 1 : got !== 0) bad++;
      }
      assert(lit === 40 && bad === 0, `frame ${f} (rotate ${90 * f}${dx ? `, offset ${dx}` : ''}): ${bad} pixels off of ${lit} in the turned box`);
    }
  },

  async 'print: scatter — a fixed shred prints its pattern bit for bit (supersample 1); display space makes a 50 % white shred over black a 50 % display grey; shapes stay in their heap'() {
    const W = 128, H = 96, e = await engine(W, H);
    const fixed = [{ kind: 'rect', at: [64, 48], size: [80, 48], pattern: 'diamonds', scale: 2, ink: '#ffffff', paper: '#000000', opacity: 1 }];
    const r = await scatterFrame(e, W, H, { count: 0, fixed, supersample: 1, fill: { jitter: 0 } });
    const rec = r.layout.records, off = [rec[14], rec[15]];
    let bad = 0;
    for (let y = 26; y < 70; y++) for (let x = 26; x < 102; x++) {
      const bit = PT.patternBit('diamonds', Math.floor((x + 0.5 - 64) / 2 + off[0]), Math.floor((y + 0.5 - 48) / 2 + off[1]), 0.5);
      if (Math.abs(r.data[(y * W + x) * 4] - bit) > 1e-3) bad++;
    }
    assert(bad === 0, `the shred's diamonds: ${bad} pixels differ from the pattern (offset ${off})`);
    let outside = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x < 23 || x > 105 || y < 23 || y > 73) && r.data[(y * W + x) * 4] > 0) outside++;
    assert(outside === 0, `${outside} pixels lit outside the shred`);
    // composition: a flat white shred at 50 % opacity over black is display 0.5 (linear 0.214) in display space, linear 0.5 in linear
    const half = [{ kind: 'rect', at: [64, 48], size: [60, 40], pattern: 'flat', tone: 1, ink: '#ffffff', paper: '#000000', opacity: 0.5 }];
    const d = await scatterFrame(e, W, H, { count: 0, fixed: half });
    const l = await scatterFrame(e, W, H, { count: 0, fixed: half, space: 'linear' });
    assert(Math.abs(d.data[(48 * W + 64) * 4] - srgbToLinear(0.5)) < 0.003, `display space: ${d.data[(48 * W + 64) * 4].toFixed(4)}, expected ${srgbToLinear(0.5).toFixed(4)}`);
    assert(Math.abs(l.data[(48 * W + 64) * 4] - 0.5) < 0.003, `linear space: ${l.data[(48 * W + 64) * 4].toFixed(4)}, expected 0.5`);
    // over what is there (load): a grey ground survives outside the shred, and is composed with it inside
    const o = await scatterFrame(e, W, H, { count: 0, fixed: half }, { under: 'return vec4f(vec3f(0.2140), 1.0);' });
    const inside = o.data[(48 * W + 64) * 4], ground = o.data[(5 * W + 5) * 4];
    assert(Math.abs(ground - 0.214) < 0.003 && Math.abs(inside - srgbToLinear(0.75)) < 0.004, `over a 50 % grey: ground ${ground.toFixed(4)}, shred ${inside.toFixed(4)} (expected display 0.75 = ${srgbToLinear(0.75).toFixed(4)})`);
    // a heap of 300 shards and blocks stays inside its placement (box ± wobble ± the largest half size)
    const heap = await scatterFrame(e, W, H, { count: 300, place: { box: [64, 48, 30, 20], wobble: 0.1, jitter: 0 }, shapes: [{ kind: 'rect', size: [[2, 10], [2, 10]] }, { kind: 'rag', size: [[4, 10], [4, 10]], rough: [1, 2] }], fill: { patterns: ['checker', 'bayer'], ink: '#fff', paper: '#888' } });
    let lit = 0, stray = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = heap.data[(y * W + x) * 4]; if (v > 0.01) { lit++; if (Math.abs(x + 0.5 - 64) > 30 * 1.1 + 10 || Math.abs(y + 0.5 - 48) > 20 * 1.1 + 10) stray++; } }
    assert(lit > 1500 && stray === 0, `heap: ${lit} lit pixels, ${stray} beyond the placement`);
  },

  async 'print: scatter reseeds per frame (repeating with the loop) or keeps one throw; fill.image cuts shapes from an image; 600 shapes at 2048² draw within budget'() {
    const W = 96, H = 96, e = await engine(W, H);
    const opts = { count: 120, place: { box: [48, 48, 30, 30] }, shapes: [{ kind: 'rect', size: [[4, 20], [4, 20]] }, { kind: 'splinter' }], fill: { patterns: { checker: 2, dots: 1 }, ink: '#fff', paper: '#555' } };
    const f0 = await scatterFrame(e, W, H, { ...opts, reseed: 'frame' }, { frameNo: 0, loop: 25 });
    const f1 = await scatterFrame(e, W, H, { ...opts, reseed: 'frame' }, { frameNo: 1, loop: 25 });
    const f25 = await scatterFrame(e, W, H, { ...opts, reseed: 'frame' }, { frameNo: 25, loop: 25 });
    const n1 = await scatterFrame(e, W, H, { ...opts, reseed: 'none' }, { frameNo: 1, loop: 25 });
    const n7 = await scatterFrame(e, W, H, { ...opts, reseed: 'none' }, { frameNo: 7, loop: 25 });
    assert(mismatches(f0.data, f1.data) > W * H * 0.1, `reseed frame: frames 0 and 1 should be different throws (${mismatches(f0.data, f1.data)} values differ)`);
    assert(mismatches(f0.data, f25.data) === 0, 'reseed frame: frame 25 of a 25-frame loop repeats frame 0');
    assert(mismatches(n1.data, n7.data) === 0, 'reseed none: every frame shows the same heap');
    assert(f0.layout.throw === 0 && f1.layout.throw === 1, `throws ${f0.layout.throw}, ${f1.layout.throw}`);
    // fill.image with imageAt 'stage': a shred over a half-black half-white image prints ink on the dark half (pattern flat)
    const g = e.beginFrame({ frame: 0, time: 0, seed: 1 });
    const photo = g.texture('photo', { format: 'rgba16float' });
    screenPass(g, { name: 'photo', out: photo, fs: '@fragment fn fs(i: VSOut) -> @location(0) vec4f { return vec4f(vec3f(step(48.0, i.pos.x)), 1.0); }' });
    const target = g.texture('target', { format: 'rgba16float' });
    const sc = S.scatter(e, { stage: [W, H], count: 0, fixed: [{ kind: 'rect', at: [48, 48], size: [80, 40], pattern: 'flat', tone: 0.5 }], fill: { image: 'photo', imageAt: 'stage', ink: '#ff0000', paper: '#0000ff' } });
    sc.render(g, { target, load: 'clear', clear: [0, 0, 0, 1], t: { frame: 0 }, image: photo });
    g.pin(target); const rb = e.readback(target, { raw: true }); e.endFrame(g); await e.shaders.check();
    const d = await rb, left = at(d, 20, 48), right = at(d, 76, 48);
    assert(left[0] > 0.95 && left[2] < 0.05 && right[2] > 0.95 && right[0] < 0.05, `cut from the image: the dark half prints ink (${left.map((v) => v.toFixed(2))}), the light half paper (${right.map((v) => v.toFixed(2))})`);
    sc.destroy();
    // budget: 600 shapes into a 2048 × 2048 target, supersample 2, timed on the GPU when the device can
    const big = { count: 600, place: { box: [1024, 1024, 560, 420] }, shapes: [{ kind: 'rect', share: 0.62, size: [[18, 320], [14, 250]] }, { kind: 'splinter', share: 0.22, length: [55, 410], width: [3, 11] }, { kind: 'strip', share: 0.03, length: [550, 1700], width: [4, 11], spread: [170, 150] }, { kind: 'rag', share: 0.13, size: [[45, 270], [37, 230]], rough: [7, 27] }],
      fill: { patterns: { checker: 5, bayer: 4, diamonds: 2, rules45: 1, grain: 1, gradient: 1, cloud: 1 }, scale: [3, 10], invert: 0.7, stencil: 0.3, opacity: [0.5, 1], ink: '#ffffff', paper: '#000000' }, reseed: 'frame' };
    const e2 = await engine(64, 64);
    const sc2 = S.scatter(e2, { stage: [2048, 2048], ...big, label: 'budget' });
    let ms = null;
    for (let f = 0; f < 6; f++) {
      const g2 = e2.beginFrame({ frame: f, time: f / 30, seed: 1 });
      const t2 = g2.texture('big', { format: 'rgba16float', width: 2048, height: 2048 });
      sc2.render(g2, { target: t2, load: 'clear', clear: [0, 0, 0, 1], t: { frame: f, loop: 25 }, name: 'heap' });
      g2.keep(t2); e2.endFrame(g2);
    }
    await e2.device.queue.onSubmittedWorkDone(); await e2.shaders.check();
    for (let k = 0; k < 40 && ms == null; k++) { await new Promise((ok) => setTimeout(ok, 25)); const last = e2.profiler.last ?? {}; if (last.heap != null) ms = ['heap', 'heap: out'].reduce((s, n) => s + (last[n] ?? 0), 0); }
    console.warn(`[print] scatter: 600 shapes at 2048² (supersample 2, display space): ${ms == null ? 'no GPU timestamps on this device' : `${ms.toFixed(2)} ms on the GPU`}`);
    if (ms != null) assert(ms < 4, `600 shapes at 2048² took ${ms.toFixed(2)} ms on the GPU, budget 4 ms`);
    sc2.destroy();
  },
};
