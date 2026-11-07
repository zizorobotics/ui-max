// CPU side of the document systems: shapes (spec → records), pixels (the rasterizer), instances (placement, the flow's
// CPU twin).   node --test tests/unit/systems.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// the engine modules touch WebGPU enums at import time; plain numbers stand in for them here
Object.assign(globalThis, {
  GPUBufferUsage: { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
  GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
  GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
  GPUMapMode: { READ: 1, WRITE: 2 },
});
const S = await import('../../lib/engine/shapes.js');
const P = await import('../../lib/engine/pixels.js');
const I = await import('../../lib/engine/instances.js');

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const ROOT = new URL('../../', import.meta.url);

// ---- shapes ----------------------------------------------------------------------------------------------------------
test('shapes: affine maps compose, invert and report their stretch', () => {
  const M = S.aff.from({ rotate: 30, scale: [2, 0.5], translate: [10, -4], origin: [5, 5] });
  const inv = S.aff.invert(M), p = [3.7, -1.2];
  const back = S.aff.apply(inv, S.aff.apply(M, p));
  assert.ok(near(back[0], p[0], 1e-9) && near(back[1], p[1], 1e-9), `round trip ${back}`);
  const [smax, smin] = S.aff.stretch(M);
  assert.ok(near(smax, 2, 1e-9) && near(smin, 0.5, 1e-9), `stretches ${smax} ${smin}`);
  // rotate is clockwise on screen (y down): +90° takes (1, 0) to (0, 1)
  const q = S.aff.apply(S.aff.from({ rotate: 90 }), [1, 0]);
  assert.ok(near(q[0], 0, 1e-12) && near(q[1], 1, 1e-12), `rotate 90 → ${q}`);
  assert.throws(() => S.aff.invert([1, 0, 0, 0, 0, 0]), /flattens the shape/);
});

test('shapes: the WGSL library is #include <shapes>: a module without imports, registered with its dependencies, once per shader', async () => {
  const { WGSL } = await import('../../lib/engine/wgsl/lib.js');
  const pure = await import('../../lib/engine/wgsl/shapes.js');
  const { Shaders } = await import('../../lib/engine/shader.js');
  assert.equal(S.SHAPES_WGSL, pure.SHAPES_WGSL, 'shapes.js re-exports the library string');
  assert.ok(WGSL.shapes.endsWith(pure.SHAPES_WGSL) && /#include <math>/.test(WGSL.shapes) && /#include <sdf>/.test(WGSL.shapes), 'registered after math and sdf');
  // nothing imported, so wgsl/lib.js loads it without the cycle lib.js → shapes.js → strokes.js → shader.js → lib.js
  assert.ok(!/^\s*import\b/m.test(readFileSync(new URL('lib/engine/wgsl/shapes.js', ROOT), 'utf8')), 'wgsl/shapes.js imports nothing');
  const count = (code, fn) => code.split(`fn ${fn}(`).length - 1;
  const code = Shaders.prototype.preprocess.call(null, '#include <sdf>\n#include <shapes>\n#include <shapes>\n@fragment fn fs() {}');
  for (const fn of ['sd2_circle', 'sd2_box', 'shp_circle', 'shp_box', 'shp_edge_cov', 'shp_cov', 'shp_rays']) assert.equal(count(code, fn), 1, `${fn} once`);
  // the shape system's own shader takes the library through the include, every shp_ function it calls defined once
  const sys = Shaders.prototype.preprocess.call(null, S.SHAPES_SYSTEM_WGSL);
  const called = new Set([...sys.matchAll(/\b(shp_\w+)\(/g)].map((m) => m[1]));
  for (const fn of called) assert.equal(count(sys, fn), 1, `${fn} defined once in the system shader`);
  assert.ok(called.size >= 10, `the system shader calls ${called.size} shp_ functions`);
});

test('shapes: the quad covers stroke, feather, the edge\'s bumps and the fringe; repeats and palettes expand', () => {
  const b = S.buildShapes({ stage: [200, 100], shapes: [{ shape: 'circle', at: [50, 50], r: 10, stroke: '#fff', strokeWidth: 4, align: 'outside', feather: 3, edge: { scallop: [5, 2] }, fringe: { length: 6 } }] });
  const p = S.packShapes(b, { scale: 1, width: 200, height: 100 });
  const q = Array.from(p.records.slice(0, 4));
  const reach = 10 + 4 + 3 + 2 + 6;   // radius + outside stroke + feather + bump + fringe
  assert.deepEqual(q.map((v) => Math.round(v)), [50 - reach - 2, 50 - reach - 2, 50 + reach + 2, 50 + reach + 2]);
  const r = S.buildShapes({ shapes: [{ shape: 'box', at: [10, 10], size: 4, repeat: { grid: [3, 2], gap: [20, 30] }, palette: ['#ff0000', '#00ff00'] }] });
  assert.equal(r.items.length, 6);
  assert.deepEqual(r.items.map((it) => it.fill.flat[0]), [1, 0, 1, 0, 1, 0]);
  const centres = r.items.map((it) => S.aff.apply(it.M, [10, 10]));
  assert.deepEqual(centres[5], [50, 40]);
  const lin = S.buildShapes({ shapes: [{ shape: 'circle', at: [0, 0], r: 1, repeat: { count: 4, step: [10, 0], rotate: 90, origin: [0, 0] } }] });
  assert.equal(lin.items.length, 4);
});

test('shapes: a closed edge fits a whole number of scallops and dashes; an edge range keeps the period', () => {
  const L = 2 * Math.PI * 30;
  const b = S.buildShapes({ shapes: [{ shape: 'circle', at: [0, 0], r: 30, edge: { scallop: [14, 3] }, stroke: '#fff', dash: [9, 7] }] });
  const it = b.items[0];
  assert.ok(near(it.edge[1], L / Math.round(L / 14), 1e-9), `period ${it.edge[1]}`);
  assert.ok(near(it.dash2[1], L / Math.round(L / 16), 1e-9) && near(it.dash[0] / it.dash2[1], 9 / 16, 1e-12), `dash total ${it.dash2[1]}`);
  const r = S.buildShapes({ shapes: [{ shape: 'circle', at: [0, 0], r: 30, edge: { scallop: [14, 3], range: [0, 50] } }] });
  assert.equal(r.items[0].edge[1], 14);
});

test('shapes: points carry cumulative arc length; an open path\'s closing edge is fill-only', () => {
  const b = S.buildShapes({ shapes: [{ shape: 'polyline', points: [[0, 0], [3, 4], [3, 10]], stroke: '#fff', fill: '#000' }] });
  const p = S.packShapes(b, { scale: 1, width: 100, height: 100 });
  const pts = Array.from(p.points);
  assert.deepEqual([pts[2], pts[6], pts[10]], [0, 5, 11]);              // s at each point
  assert.deepEqual([pts[3], pts[7], pts[11]], [1, 2, -(0 + 1)]);         // next point; the last closes back (fill only)
  const u = new Uint32Array(p.records.buffer, p.records.byteOffset, 76);
  assert.equal(u[20] & 255, 9); assert.ok((u[20] >> 8) & 4, 'flagged open');
  const holes = S.buildShapes({ shapes: [{ shape: 'polygon', points: [[[0, 0], [10, 0], [10, 10], [0, 10]], [[2, 2], [8, 2], [8, 8], [2, 8]]] }] });
  const ph = S.packShapes(holes, { scale: 1, width: 100, height: 100 });
  assert.equal(ph.points.length / 4, 8);
  assert.equal(Array.from(ph.points)[4 * 7 + 3], 4, 'the hole closes onto its own first point');
});

test('shapes: star and ngon vertices, the outline of analytic shapes, gradients premultiplied in OKLab', () => {
  const st = S.buildShapes({ shapes: [{ shape: 'star', at: [0, 0], r: 10, n: 5, inner: 0.4 }] }).items[0].geo.contours[0].pts;
  assert.equal(st.length, 10);
  assert.ok(near(st[0][0], 0, 1e-12) && near(st[0][1], -10, 1e-12), 'the first point is straight up');
  assert.ok(near(Math.hypot(...st[1]), 4, 1e-12), 'inner points at 0.4 r');
  const caps = S.buildShapes({ shapes: [{ shape: 'capsule', from: [0, 0], to: [40, 0], r: 5, stroke: '#fff', dash: [3, 2] }] }).items[0];
  assert.ok(near(caps.geo.L, 80 + 2 * Math.PI * 5, 0.5), `capsule outline ${caps.geo.L} (80 + 10π, its caps inscribed within 0.1 px)`);
  const g = S.buildShapes({ shapes: [{ shape: 'box', at: [0, 0], size: 10, fill: { linear: {}, stops: [[0, '#ff000080'], [1, '#0000ff']] } }] }).items[0].fill.grad;
  assert.equal(g.space, 2);
  const lab = S.linearToOklab([1, 0, 0]), a = 128 / 255;
  assert.ok(g.stops[0].c.slice(0, 3).every((v, k) => near(v, lab[k] * a, 1e-9)) && near(g.stops[0].c[3], a, 1e-9), 'stop 0 premultiplied');
  assert.deepEqual(g.geo.map((v) => +v.toFixed(6) + 0), [0, -5, 0, 5], 'CSS 180deg: top to bottom over the box');
  assert.deepEqual(S.listShapes().map((s) => s.shape), ['circle', 'ellipse', 'box', 'rect', 'roundBox', 'capsule', 'line', 'ring', 'arc', 'pie', 'ngon', 'star', 'polygon', 'polyline', 'path', 'rays']);
});

test('shapes: wrong specs fail with what is allowed', () => {
  assert.throws(() => S.buildShapes({ shapes: [{ shape: 'circel', at: [0, 0] }] }), /unknown shape "circel" \(known: circle, ellipse/);
  assert.throws(() => S.buildShapes({ shapes: [{ shape: 'circle', at: [0, 0], r: 3, stoke: '#fff' }] }), /unknown key "stoke"/);
  assert.throws(() => S.buildShapes({ shapes: [{ shape: 'box', rect: [0, 0, 1] }] }), /rect must be \[x, y, w, h\]/);
  assert.throws(() => S.buildShapes({ shapes: [{ shape: 'circle', at: [0, 0], fill: { radial: {}, stops: [] } }] }), /1 to 16 stops/);
  assert.throws(() => S.buildShapes({ shapes: [{ shape: 'circle', at: [0, 0], edge: { bumps: [1, 2] } }] }), /names one of scallop, zigzag, wave/);
  assert.throws(() => S.buildShapes({ shapes: [{ shape: 'circle', at: [0, 0], fill: '#fff', stroke: { linear: {}, stops: ['#000'] }, blend: 'burn' }] }), /blend must be one of/);
});

// ---- pixels ----------------------------------------------------------------------------------------------------------
const grid = (sp, legend, palette) => { const slots = { palette: palette ?? [], byKey: new Map(), colors: [], next: 3 + (palette?.length ?? 0) }; return P.rasterSprite(sp, 'sprite', Object.assign(Object.create(Object.getPrototypeOf(P.buildPixels({ sprites: [{ rows: ['#'] }] }).sprites[0])), {}), legend); };
// rasterize one sprite and print it as rows of slots (0 = transparent)
function draw(sp, opts = {}) {
  const b = P.buildPixels({ ...opts, sprites: [sp] });
  const s = b.sprites[0], f = s.frames[sp.frame ?? 0];
  return { rows: Array.from({ length: s.h }, (_, y) => Array.from(f.slice(y * s.w, y * s.w + s.w)).join('')), x0: s.x0, y0: s.y0, w: s.w, h: s.h };
}

test('pixels: rows, runs, rects, pixels, lines and where paint the same picture', () => {
  const want = draw({ rows: ['###..', '#.#..', '###.#'] }).rows;
  assert.deepEqual(draw({ runs: { 0: [[0, 2]], 1: [0, 2], 2: [[0, 2], 4] } }).rows, want);
  assert.deepEqual(draw({ draw: [{ rect: [0, 0, 2, 2] }, { pixels: [[1, 1]], color: 'clear' }, { pixels: [[4, 2]] }] }).rows, want);
  assert.deepEqual(draw({ draw: [{ lines: [[0, 0, 2, 0], [0, 2, 2, 2], [0, 1, 0, 1], [2, 1, 2, 1], [4, 2, 4, 2]] }] }).rows, want);
  assert.deepEqual(draw({ draw: [{ rect: [0, 0, 4, 2], vars: { ring: 'x <= 2 && !(x == 1 && y == 1)' }, where: 'ring || (x == 4 && y == 2)' }] }).rows, want);
  // Bresenham: a 1-pixel diagonal
  assert.deepEqual(draw({ line: [0, 0, 3, 3] }).rows, ['1000', '0100', '0010', '0001']);
});

test('pixels: element mirror and copies paint both; a sprite mirror makes the right half the left one\'s image', () => {
  assert.deepEqual(draw({ draw: [{ pixels: [[0, 0], [1, 1]], mirror: 2.5 }] }).rows, ['100001', '010010']);
  assert.deepEqual(draw({ draw: [{ rect: [0, 0, 0, 0], copies: [[2, 0], [4, 1]] }] }).rows, ['10100', '00001']);
  // the sprite's own mirror overwrites what was drawn past the axis
  assert.deepEqual(draw({ rows: ['##...#'], mirror: 2.5 }).rows, ['110011']);
  // rows keep their blank margin: the grid is the rows' rectangle
  const m = draw({ rows: ['', '', '..#'] });
  assert.equal(m.w, 3); assert.equal(m.h, 3);
});

test('pixels: colours are slots that keep their numbers (ink 1, paper 2, palette, legend, literal colours)', () => {
  const b = P.buildPixels({ ink: '#ff0000', paper: '#0000ff', palette: ['#00ff00'], legend: { '+': '#ffffff' }, sprites: [{ rows: ['#o0+.'] }, { rect: [0, 0, 0, 0], color: '#123456' }] });
  assert.deepEqual(Array.from(b.sprites[0].frames[0]), [1, 2, 3, 4, 0]);
  assert.equal(b.sprites[1].frames[0][0], 5);
  assert.deepEqual(Array.from(b.colors.slice(4, 8)), [1, 0, 0, 1]);           // ink, linear
  assert.deepEqual(Array.from(b.colors.slice(16, 20)), [1, 1, 1, 1]);         // the legend's '+'
  // a cache keeps unchanged sprites: moving one re-rasterizes nothing
  const cache = P.pixelsCache();
  P.buildPixels({ sprites: [{ rows: ['##'], origin: [0, 0] }] }, cache);
  const again = P.buildPixels({ sprites: [{ rows: ['##'], origin: [5, 5], frame: 0, opacity: 0.5 }] }, cache);
  assert.equal(again.rastered, 0);
});

test('pixels: wrong specs fail with what is allowed', () => {
  assert.throws(() => P.buildPixels({ sprites: [{ rows: ['#?'] }] }), /"\?" is not in the legend/);
  assert.throws(() => P.buildPixels({ sprites: [{ runs: { a: [1] } }] }), /a runs key is a row "75" or rows "76-77"/);
  assert.throws(() => P.buildPixels({ sprites: [{ where: 'x > 1' }] }), /"where" paints inside a region/);
  assert.throws(() => P.buildPixels({ sprites: [{ rect: [0, 0, 1, 1], where: 'x > z' }] }), /unknown name "z"/);
  assert.throws(() => P.buildPixels({ sprites: [{ rects: [[0, 0, 1]] }] }), /inclusive corners/);
  assert.throws(() => P.buildPixels({ sprites: [{ rows: ['#'], mirror: 1.25 }] }), /whole or half art pixel/);
  assert.throws(() => P.buildPixels({ sprites: [{ rows: ['#'], skale: 3 }] }), /unknown key "skale"/);
});

test('pixels: the house recipe\'s roof rules paint what the calibration code\'s loops painted', () => {
  const doc = JSON.parse(readFileSync(new URL('recipes/pixel-1bit/house-props-doc.json', ROOT), 'utf8'));
  const b = P.buildPixels(doc.systems.sheet);
  const house = b.sprites[0];
  assert.equal(house.w, 140); assert.equal(house.h, 118);
  const at = (x, y) => house.frames[0][y * house.w + x];
  // the left roof plane as the calibration piece drew it (a JS loop), checked where nothing later paints over it
  let checked = 0;
  for (let y = 2; y <= 43; y++) for (let x = 34; x <= 80; x++) {
    const u = x + 2 * y; if (u < 86) continue;
    const ink = u % 8 >= 6 || x % 10 === (Math.floor(u / 8) % 2 ? 3 : 9);
    assert.equal(at(x, y), ink ? 1 : 0, `left roof at (${x}, ${y})`); checked++;
  }
  // the dark plane: white mortar on black brick
  for (let y = 2; y <= 20; y++) for (let x = 88; x <= 104; x++) {
    const v = x - 2 * y; if (v > 81) continue;
    const m = ((v % 8) + 8) % 8, k = Math.floor((v - 4) / 8);
    const white = m === 2 || m === 3 || x % 10 === (((k % 2) + 2) % 2 ? 4 : 8);
    assert.equal(at(x, y), white ? 0 : 1, `right roof at (${x}, ${y})`); checked++;
  }
  assert.ok(checked > 1000, `${checked} roof pixels checked`);
  // the porch is mirror-symmetric about 83.5 on its mirrored rows
  for (const y of [75, 80, 94]) for (let x = 31; x <= 70; x++) assert.equal(at(x, y), at(167 - x, y), `porch row ${y} at ${x}`);
});

// ---- instances -------------------------------------------------------------------------------------------------------
test('instances: the flow twin: vortex, radial, a direction, planar damping; curl is divergence-free', () => {
  const v = I.flowAt([1, 0.3, 0], { flow: 'vortex', axis: [0, 1, 0] });
  assert.ok(near(v[0], 0, 1e-12) && near(v[1], 0, 1e-12) && near(v[2], -1, 1e-12), `vortex round +Y at +X goes −Z: ${v}`);
  assert.deepEqual(I.flowAt([2, 3, 4], { flow: [0, 0, 5] }), [0, 0, 1]);
  const r = I.flowAt([3, 0, 4], { flow: 'radial' });
  assert.ok(near(r[0], 0.6, 1e-12) && near(r[2], 0.8, 1e-12));
  const flat = I.flowAt([0.2, 0.1, 0.3], { flow: [1, 0, 1], planar: 0 });
  assert.deepEqual(flat, [1, 0, 0]);
  // div(curl F) = 0: with the curl's own step, central differences commute, so the discrete divergence of the discrete
  // curl vanishes (a wrong offset in any of its six terms would not)
  for (const p of [[0.3, -0.2, 0.7], [1.4, 0.9, -0.3], [-2, 0.5, 0.25]]) {
    const h = 0.01, c = (q) => I.curl3(q, h);
    const div = (c([p[0] + h, p[1], p[2]])[0] - c([p[0] - h, p[1], p[2]])[0] + c([p[0], p[1] + h, p[2]])[1] - c([p[0], p[1] - h, p[2]])[1] + c([p[0], p[1], p[2] + h])[2] - c([p[0], p[1], p[2] - h])[2]) / (2 * h);
    const mag = Math.hypot(...c(p));
    assert.ok(Math.abs(div) < 1e-3 * Math.max(1, mag), `div curl at ${p}: ${div} (|curl| ${mag.toFixed(3)})`);
  }
  for (let k = 0; k < 200; k++) { const n = I.snoise3(k * 0.37, k * 0.11 - 3, k * 0.05); assert.ok(n >= -1.01 && n <= 1.01 && Number.isFinite(n)); }
  assert.equal(I.snoise3(0.1, 0.2, 0.3), I.snoise3(0.1, 0.2, 0.3));
  assert.throws(() => I.flowParams({ flow: 'swirl' }), /flow must be curl, noise, vortex, radial or a direction/);
});

test('instances: placements count their points; lights and the placement numbers come from data', () => {
  assert.equal(I.placementOf({ lattice: [4, 5, 6] }).count, 120);
  assert.deepEqual(I.placementOf({ lattice: [2, 2, 2], box: [[0, 1, 2], [3, 4, 5]] }).hi, [3, 4, 5]);
  assert.equal(I.placementOf({ scatter: 500, sphere: 2 }).mode, I.MODES.sphere);
  assert.equal(I.placementOf({ points: [[0, 0, 0], [1, 2, 3]] }).count, 2);
  assert.equal(I.placementOf('@logo').mode, I.MODES.image);
  assert.throws(() => I.placementOf({ grid: 3 }), /needs lattice, scatter, points or image/);
  assert.throws(() => I.placementOf({ lattice: [2, 2] }), /\[nx, ny, nz\]/);
  const L = I.lightsOf([{ key: [-3, 8, 0.5], intensity: 75 }, { hemi: [[0.1, 0.1, 0.1], [0, 0, 0]] }, { sun: [1, 2, 1] }]);
  assert.equal(L.length, 3); assert.equal(L[0].intensity, 75);
  assert.throws(() => I.lightsOf([{ lamp: [0, 1, 0] }]), /a light is \{ key \| fill/);
  // a 2-step streamline of capsules: each element spans its step; no streamline: tip to tip minus the caps
  const place = I.placementOf({ lattice: [3, 3, 3] });
  const a = I.placeValues({ mesh: 'capsule', radius: 0.02, streamline: { steps: 2, length: 0.3, overlap: 1.5 } }, place);
  assert.deepEqual(a.stream.map((x) => +x.toFixed(6)), [2, 0.3, 0.225, 0]);
  const b = I.placeValues({ mesh: 'capsule', radius: 0.02, length: 0.2 }, place);
  assert.ok(near(b.stream[2], 0.16, 1e-12) && b.u_capsule === 1);
  const c = I.placeValues({ mesh: 'box', size: [0.1, 0.4, 0.2], orient: { flow: 'curl', drift: 2 } }, place, 0.25);
  assert.deepEqual([c.u_capsule, c.stream[2], c.flow[2]], [0, 0.4, 0.5]);
});
