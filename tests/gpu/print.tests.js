// print.js and image.js on the GPU. Every name starts with "print:" (node tools/test-gpu.mjs --module print).
import { engine, assert } from './harness.js';

const P = await import('../../lib/engine/print.js');
const I = await import('../../lib/engine/image.js');
const { screenPass } = await import('../../lib/engine/post.js');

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
const PATTERN = 'let p = i.pos.xy; let v = 0.5 + 0.35 * sin(p.x * 0.11) * cos(p.y * 0.07) + 0.1 * sin((p.x + p.y) * 0.031); return vec4f(vec3f(v * v), 1.0);';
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
};
