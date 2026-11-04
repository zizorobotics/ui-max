// The CPU half of lib/engine/strokes.js: SVG path data, the join geometry the shader mirrors, the packed drawing,
// the generators. node --test tests/unit/strokes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { svgSubpaths, flattenSvg, placementMatrix, buildStrokeGeometry, collectPaths, joinInfo, generate, listGenerators, toHalf, rgba, strokeTransform } from '../../lib/engine/strokes.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// distance from p to a polyline
function toPolyline(p, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], ab = [b[0] - a[0], b[1] - a[1]], L = ab[0] ** 2 + ab[1] ** 2;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / L)) : 0;
    best = Math.min(best, dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]));
  }
  return best;
}
const u32 = (buf, i) => new Uint32Array(buf, 256)[i];
const f32 = (buf, i) => new Float32Array(buf, 256)[i];

test('svg: absolute and relative lines, H / V, implicit repeats after M, Z, packed numbers', () => {
  const abs = flattenSvg('M10 10 L20 10 H30 V20 Z')[0], rel = flattenSvg('m10 10 l10 0 h10 v10 z')[0];
  assert.deepEqual(abs.points, [[10, 10], [20, 10], [30, 10], [30, 20]]);
  assert.deepEqual(rel.points, abs.points);
  assert.ok(abs.closed && rel.closed);
  assert.deepEqual(flattenSvg('M0 0 10 0 10 10')[0].points, [[0, 0], [10, 0], [10, 10]], 'pairs after M are lines');
  assert.deepEqual(flattenSvg('m5 5 10 0 0 10')[0].points, [[5, 5], [15, 5], [15, 15]], 'pairs after m are relative lines');
  assert.deepEqual(flattenSvg('M0,0L10-5.5.5 1.5')[0].points, [[0, 0], [10, -5.5], [0.5, 1.5]], 'packed numbers: "-5.5.5" is -5.5 then .5');
  assert.deepEqual(flattenSvg('M0 0l1e1 0')[0].points, [[0, 0], [10, 0]], 'exponents');
  const two = flattenSvg('M0 0 L10 0 Z L0 10');   // after Z the next subpath starts where the last one did
  assert.equal(two.length, 2);
  assert.deepEqual(two[1].points, [[0, 0], [0, 10]]);
  assert.throws(() => svgSubpaths('L 10 10'), /must start with M/);
  assert.throws(() => svgSubpaths('M 0 0 L 10'), /expected a number at character/);
  assert.throws(() => svgSubpaths('M 0 0 Z 5 5'), /numbers after Z/);
});

test('svg: cubic and quadratic curves (with S / T reflections) flatten within the tolerance', () => {
  const cubic = (p0, p1, p2, p3, t) => { const u = 1 - t; return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]); };
  for (const tol of [0.25, 0.05]) {
    const pts = flattenSvg('M10 80 C 40 10, 65 10, 95 80 S 150 150, 180 80', { tolerance: tol })[0].points;
    let worst = 0;
    for (let k = 0; k <= 400; k++) {
      const t = k / 400;
      worst = Math.max(worst, toPolyline(cubic([10, 80], [40, 10], [65, 10], [95, 80], t), pts), toPolyline(cubic([95, 80], [125, 150], [150, 150], [180, 80], t), pts));
    }
    assert.ok(worst <= tol, `cubic + S at tolerance ${tol}: worst ${worst.toFixed(4)}`);
  }
  const q = flattenSvg('M10 80 Q 52.5 10, 95 80 T 180 80', { tolerance: 0.1 })[0].points;
  const quad = (p0, p1, p2, t) => { const u = 1 - t; return [0, 1].map((k) => u * u * p0[k] + 2 * u * t * p1[k] + t * t * p2[k]); };
  let worst = 0;
  for (let k = 0; k <= 400; k++) worst = Math.max(worst, toPolyline(quad([10, 80], [52.5, 10], [95, 80], k / 400), q), toPolyline(quad([95, 80], [137.5, 150], [180, 80], k / 400), q));
  assert.ok(worst <= 0.1, `Q + T reflection: worst ${worst.toFixed(4)}`);
  assert.deepEqual(q[q.length - 1], [180, 80]);
});

test('svg: arcs (sweep and large-arc flags, packed flags, radii too small, zero radius)', () => {
  // sweep 1 runs clockwise on screen: from (0, 0) round (50, 0) the semicircle bulges up to y = −50
  const up = flattenSvg('M0 0 A 50 50 0 0 1 100 0', { tolerance: 0.01 })[0].points, down = flattenSvg('M0 0 A 50 50 0 0 0 100 0', { tolerance: 0.01 })[0].points;
  assert.ok(near(Math.min(...up.map((p) => p[1])), -50, 0.02) && near(Math.max(...down.map((p) => p[1])), 50, 0.02), 'sweep picks the side');
  for (const p of up) assert.ok(near(dist(p, [50, 0]), 50, 1e-6), 'on the circle');
  // a quarter: small arc round (0, 0), large arc round (100, 100)
  const small = flattenSvg('M100 0 A100 100 0 0 1 0 100', { tolerance: 0.01 })[0].points, large = flattenSvg('M100 0 A100 100 0 1 1 0 100', { tolerance: 0.01 })[0].points;
  assert.ok(small.every((p) => near(dist(p, [0, 0]), 100, 1e-6)) && large.every((p) => near(dist(p, [100, 100]), 100, 1e-6)), 'the flags choose the centre');
  assert.ok(large.length > small.length * 2, 'the large arc is three quarters of a turn');
  assert.deepEqual(flattenSvg('M100 0a100 100 0 0110 0')[0].points.at(-1), [110, 0], 'packed flags "01" are two flags');
  const scaled = flattenSvg('M0 0 A 1 1 0 0 1 100 0', { tolerance: 0.01 })[0].points;
  assert.ok(scaled.every((p) => near(dist(p, [50, 0]), 50, 1e-6)), 'radii too small for the chord grow to fit it (a semicircle)');
  assert.deepEqual(flattenSvg('M0 0 A 0 10 0 0 1 10 0')[0].points, [[0, 0], [10, 0]], 'a zero radius is a line');
  const tol = flattenSvg('M0 0 A 300 300 0 0 1 600 0', { tolerance: 0.25 })[0].points;
  let worst = 0; for (let k = 0; k <= 2000; k++) { const a = Math.PI + Math.PI * k / 2000; worst = Math.max(worst, toPolyline([300 + 300 * Math.cos(a), 300 * Math.sin(a)], tol)); }
  assert.ok(worst <= 0.25, `a 300 px arc within 0.25 px: worst ${worst.toFixed(4)}`);
});

test('svg: placement maps a viewBox onto a rect (meet, centred), rotates about the rect centre, and flattens in output pixels', () => {
  const M = placementMatrix({ viewBox: [0, 0, 24, 12], rect: [100, 100, 200, 200] });
  const p = flattenSvg('M0 0 L24 12', { viewBox: [0, 0, 24, 12], rect: [100, 100, 200, 200] })[0].points;
  assert.deepEqual(p, [[100, 150], [300, 250]], 'meet: scale 200/24, centred vertically');
  assert.equal(M[0], 200 / 24);
  const slice = flattenSvg('M0 0 L24 12', { viewBox: [0, 0, 24, 12], rect: [100, 100, 200, 200], fit: 'slice' })[0].points;
  assert.deepEqual(slice, [[0, 100], [400, 300]], 'slice: scale 200/12, centred horizontally');
  const r = flattenSvg('M10 0 L20 0', { rotate: 90, origin: [0, 0], translate: [5, 5] })[0].points;
  assert.ok(near(r[0][0], 5, 1e-9) && near(r[0][1], 15, 1e-9) && near(r[1][1], 25, 1e-9), `rotate 90° (clockwise on screen) then translate: ${JSON.stringify(r)}`);
  // a tiny viewBox scaled up 100×: the circle is still within 0.25 output px
  const c = flattenSvg('M0 1 A1 1 0 1 1 2 1 A1 1 0 1 1 0 1', { viewBox: [0, 0, 2, 2], rect: [0, 0, 200, 200], tolerance: 0.25 })[0].points;
  let worst = 0; for (let k = 0; k < 720; k++) { const a = k / 720 * 2 * Math.PI; worst = Math.max(worst, toPolyline([100 + 100 * Math.cos(a), 100 + 100 * Math.sin(a)], c)); }
  assert.ok(worst <= 0.25, `scaled arc tolerance in output px: ${worst.toFixed(4)}`);
  assert.throws(() => placementMatrix({ viewBox: [0, 0, 1, 1] }), /needs rect/);
});

test('joins: mirror normal, miter ratio and the miter-limit fallback to bevel', () => {
  const right = joinInfo([1, 0], [0, 1], { join: 'miter', miterLimit: 4 });
  assert.ok(near(right.ratio, Math.SQRT2, 1e-12) && right.kind === 'miter' && near(right.cosHalf, Math.SQRT1_2, 1e-12));
  assert.ok(near(right.h[0], Math.SQRT1_2, 1e-12) && near(right.h[1], Math.SQRT1_2, 1e-12), 'the mirror normal is the mean direction');
  assert.ok(near(right.m[0], Math.SQRT1_2, 1e-12) && near(right.m[1], -Math.SQRT1_2, 1e-12), 'the outer miter points away from the turn');
  // 30° between the segments (a 150° turn): ratio 1 / sin(15°) = 3.864
  const dv = [Math.cos(Math.PI * 5 / 6), Math.sin(Math.PI * 5 / 6)];
  const keep = joinInfo([1, 0], dv, { join: 'miter', miterLimit: 4 }), cut = joinInfo([1, 0], dv, { join: 'miter', miterLimit: 3.8 });
  assert.ok(near(keep.ratio, 1 / Math.sin(Math.PI / 12), 1e-9) && keep.kind === 'miter' && cut.kind === 'bevel', `ratio ${keep.ratio.toFixed(4)}: miter under limit 4, bevel under 3.8`);
  assert.equal(joinInfo([1, 0], dv, { join: 'round' }).kind, 'round');
  assert.equal(joinInfo([1, 0], dv, { join: 'bevel' }).kind, 'bevel');
  const straight = joinInfo([0, 1], [0, 1], { join: 'bevel' });
  assert.ok(straight.kind === 'miter' && near(straight.cosHalf, 1) && straight.h[1] === 1, 'straight on: no cut, the mirror line is the perpendicular');
  const hairpin = joinInfo([1, 0], [-1, 0], { join: 'miter' });
  assert.ok(hairpin.kind === 'bevel' && hairpin.h[0] === -0 + 0 && hairpin.h[1] === 1, `a hairpin's mirror line runs along it: h = ${hairpin.h}`);
});

test('geometry: counts (repeats dropped, closing point, dots), segments and triangles, arc length, flags', () => {
  const g = buildStrokeGeometry({ paths: [
    [[0, 0], [10, 0], [10, 0], [10, 10]],                          // a repeat is dropped: 3 points, 2 segments
    { points: [[0, 0], [10, 0], [10, 10], [0, 0]], closed: true },  // a closing point equal to the first is dropped, then the loop closes: 4 points
    [[5, 5]],                                                        // a lone point: a dot (a zero-length segment)
    { points: [[0, 0], [3, 4]], color: '#ff0000', width: 4, opacity: 0.5 },
  ] });
  assert.equal(g.pathCount, 4);
  assert.equal(g.pointCount, 3 + 4 + 2 + 2);
  assert.equal(g.segments, 2 + 3 + 1 + 1);
  assert.equal(g.triangles, 2 * g.segments);
  // path records: first, count, flags (1 closed, 2 own colour), width, length, length before
  const rec = (p, k) => (k === 4 || k === 5 || k === 6 ? u32(g.paths, p * 12 + k) : f32(g.paths, p * 12 + k));
  assert.deepEqual([rec(0, 4), rec(0, 5), rec(0, 6)], [0, 3, 0]);
  assert.deepEqual([rec(1, 4), rec(1, 5), rec(1, 6)], [3, 4, 1]);
  assert.ok(near(rec(1, 8), 10 + 10 + Math.SQRT2 * 10, 1e-5), `closed triangle length ${rec(1, 8)}`);
  assert.ok(near(rec(1, 9), 20, 1e-6), 'length before the second path');
  assert.deepEqual([rec(3, 6), rec(3, 7), rec(3, 8)], [2, 4, 5]);
  assert.ok(near(rec(3, 0), 1, 1e-6) && rec(3, 1) === 0 && near(rec(3, 3), 0.5, 1e-6), 'own colour (linear) with opacity in alpha');
  // points: x, y, z, s, pressure, path; the closing point repeats the first with s = the full length
  const pt = (i, k) => (k === 5 ? u32(g.points, i * 8 + k) : f32(g.points, i * 8 + k));
  assert.deepEqual([pt(6, 0), pt(6, 1), pt(6, 5)], [0, 0, 1]);
  assert.ok(near(pt(6, 3), rec(1, 8), 1e-5), 'the closing point carries the whole length');
  assert.ok(pt(7, 0) === 5 && pt(8, 0) === 5 && pt(8, 3) === 0, 'a dot is the point twice');
  assert.ok(near(g.totalLength, 20 + 20 + 10 * Math.SQRT2 + 0 + 5, 1e-9));
  assert.deepEqual(g.bounds, [0, 0, 10, 10]);
});

test('geometry: pressure, per-point colour (halves), world space, resampling for tremor, the guard header', () => {
  const g = buildStrokeGeometry({ paths: [{ points: [[0, 0, 0.5], [10, 0, 1]], colors: [[1, 0, 0, 1], [0, 0, 1, 0.5]] }] });
  assert.ok(near(f32(g.points, 4), 0.5) && near(f32(g.points, 12), 1), 'third number is pressure in pixel space');
  assert.equal(u32(g.points, 6), toHalf(1) | (toHalf(0) << 16));
  assert.equal(u32(g.points, 15), toHalf(1) | (toHalf(0.5) << 16));
  assert.equal(toHalf(1), 0x3c00); assert.equal(toHalf(0.5), 0x3800); assert.equal(toHalf(-2), 0xc000); assert.equal(toHalf(65504), 0x7bff);
  const w = buildStrokeGeometry({ space: 'world', paths: [[[0, 0, 1], [0, 2, 1, 0.25]]] });
  assert.ok(f32(w.points, 2) === 1 && near(f32(w.points, 12), 0.25) && w.bounds.length === 6, 'world: [x, y, z(, pressure)]');
  const r = buildStrokeGeometry({ paths: [[[0, 0], [100, 0]]], tremor: { amp: 1, wavelength: 48 } });
  assert.equal(r.pointCount, 26, 'tremor resamples to wavelength/12 = 4 px: 25 segments');
  const fixed = buildStrokeGeometry({ paths: [[[0, 0], [100, 0]]], resample: 10 });
  assert.equal(fixed.pointCount, 11);
  assert.equal(new Uint8Array(g.points, 0, 256).every((b) => b === 0), true, 'a zeroed 256-byte guard in front');
  const empty = buildStrokeGeometry({});
  assert.ok(empty.pointCount === 0 && empty.points.byteLength === 256 + 32, 'an empty drawing still has a bindable buffer');
});

test('smoothing: paths drawn round their corners with curves.js, pressure carried along', () => {
  const raw = [[0, 0, 1], [100, 0, 0.2], [100, 100, 1]];
  const [plain] = collectPaths({ paths: [raw] });
  const [soft] = collectPaths({ paths: [{ points: raw, smooth: 'corners', tension: 0 }] });
  const [tight] = collectPaths({ paths: [{ points: raw, smooth: 'corners', tension: 0.9 }] });
  assert.equal(plain.a.length / 9, 3);
  assert.ok(soft.a.length / 9 > 10, `the bend is sampled: ${soft.a.length / 9} points`);
  const corner = (p) => { let best = Infinity; for (let i = 0; i < p.a.length; i += 9) best = Math.min(best, Math.hypot(p.a[i] - 100, p.a[i + 1])); return best; };
  assert.ok(corner(soft) > 20 && corner(tight) < 8, `loose bends pass far from the corner (${corner(soft).toFixed(1)}), tight ones close (${corner(tight).toFixed(1)})`);
  const pressures = []; for (let i = 3; i < soft.a.length; i += 9) pressures.push(soft.a[i]);
  assert.ok(near(pressures[0], 1) && near(pressures.at(-1), 1) && Math.min(...pressures) < 0.5, 'pressure follows the line');
  const [top] = collectPaths({ paths: [raw], smooth: 'smooth' });
  assert.ok(top.a.length / 9 > 10, 'a system-wide smooth applies to every path');
  const [perPoint] = collectPaths({ paths: [{ points: [[0, 0], { p: [100, 0], tension: 1 }, [100, 100]], smooth: 'corners' }] });
  assert.ok(corner(perPoint) < 1e-6, 'a point with tension 1 stays a sharp corner');
});

test('arrows: open heads at the asked end, size and angle; filled heads; per path, per generator, system-wide', () => {
  const [shaft, headPath] = collectPaths({ paths: [{ points: [[0, 0], [100, 0]], arrow: 'end', arrowSize: 10, arrowAngle: 30 }] });
  const pts = []; for (let i = 0; i < headPath.a.length; i += 9) pts.push([headPath.a[i], headPath.a[i + 1]]);
  assert.equal(pts.length, 3);
  assert.ok(near(pts[1][0], 100) && near(pts[1][1], 0), 'the tip is the end point');
  assert.ok(near(pts[0][0], 100 - 10 * Math.cos(Math.PI / 6), 1e-9) && near(Math.abs(pts[0][1]), 5, 1e-9) && near(pts[2][1], -pts[0][1], 1e-9), `barbs at 30° back from the tip: ${JSON.stringify(pts)}`);
  assert.equal(shaft.a.length / 9, 2);
  const both = collectPaths({ paths: [[[0, 0], [50, 50]]], arrow: 'both' });
  assert.equal(both.length, 3, 'a shaft and two heads');
  const filled = collectPaths({ paths: [{ points: [[0, 0], [100, 0]], arrow: 'start', arrowFill: true, arrowSize: 12, width: 1 }] });
  assert.ok(filled.length > 4 && filled[1].closed, `a filled head: its outline and ${filled.length - 2} fill strokes`);
  const gen = collectPaths({ generate: [{ shape: 'line', from: [0, 0], to: [0, 40], arrow: 'end' }] });
  assert.ok(gen.length === 2 && near(gen[1].a[9 + 1], 40), 'a generated line takes an arrow too');
  assert.equal(collectPaths({ space: 'world', paths: [[[0, 0, 0], [1, 0, 0]]], arrow: 'end' }).length, 1, 'world space: no heads');
  assert.throws(() => collectPaths({ paths: [[[0, 0], [1, 0]]], arrow: 'tip' }), /arrow must be end, start or both/);
});

test('generators: deterministic, the shapes they claim, every one listed', () => {
  for (const { shape, defaults } of listGenerators()) {
    const a = generate({ shape, ...defaults }), b = generate({ shape, ...defaults });
    assert.deepEqual(a, b, `${shape} is deterministic`);
    assert.ok(a.length > 0 && a.every((p) => p.points.length >= 2), `${shape} draws something`);
  }
  const c = generate({ shape: 'circle', center: [50, 50], radius: 40, tolerance: 0.1 })[0];
  assert.ok(c.closed && c.points.every((p) => near(dist(p, [50, 50]), 40, 1e-9)), 'circle: closed, on its radius');
  let sag = 0; for (let i = 0; i < c.points.length; i++) { const p = c.points[i], q = c.points[(i + 1) % c.points.length]; sag = Math.max(sag, 40 - dist([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], [50, 50])); }
  assert.ok(sag <= 0.1 + 1e-9, `circle sagitta ${sag.toFixed(4)} ≤ tolerance`);
  const arc = generate({ shape: 'arc', center: [0, 0], radius: 10, start: 0, end: 90 })[0];
  assert.ok(!arc.closed && near(arc.points[0][0], 10) && near(arc.points.at(-1)[1], 10), 'arc from 0° to 90° (clockwise on screen: toward +y)');
  const star = generate({ shape: 'star', radius: 10, inner: 0.5, points: 5 })[0];
  assert.ok(star.points.length === 10 && star.points.every((p, k) => near(Math.hypot(...p), k % 2 ? 5 : 10, 1e-9)), 'star alternates radius and inner');
  const sp = generate({ shape: 'spiral', radius: 100, turns: 3 })[0];
  assert.ok(near(Math.hypot(...sp.points.at(-1)), 100, 1e-9) && near(Math.hypot(...sp.points[0]), 0, 1e-9), 'spiral runs from inner to radius');
  const log = generate({ shape: 'spiral', kind: 'log', radius: 100, inner: 1, turns: 4 })[0];
  assert.ok(near(Math.hypot(...log.points.at(-1)), 100, 1e-6), 'log spiral ends at radius');
  const hatch = generate({ shape: 'hatch', rect: [0, 0, 100, 50], angle: 0, spacing: 10 });
  assert.equal(hatch.length, 4, 'horizontal hatch every 10 px across a 50 px rect: y = 10, 20, 30, 40');
  assert.ok(hatch.every((p) => p.points.every((q) => q[0] >= -1e-9 && q[0] <= 100 + 1e-9)), 'clipped to the rect');
  const diag = generate({ shape: 'hatch', rect: [0, 0, 100, 100], angle: 45, spacing: 5 });
  const offs = diag.map((p) => (-Math.SQRT1_2 * p.points[0][0] + Math.SQRT1_2 * p.points[0][1])).sort((x, y) => x - y);
  assert.ok(offs.slice(1).every((o, k) => near(o - offs[k], 5, 1e-9)), 'hatch lines exactly `spacing` apart');
  const tri = generate({ shape: 'hatch', polygon: [[0, 0], [100, 0], [0, 100]], angle: 90, spacing: 20 });
  assert.ok(tri.every((p) => p.points.every((q) => q[0] + q[1] <= 100 + 1e-9)), 'a polygon clips the hatch');
  assert.equal(generate({ shape: 'hatch', rect: [0, 0, 100, 50], angle: 0, spacing: 10, cross: true }).length, 4 + 9);
  assert.equal(generate({ shape: 'grid', rect: [0, 0, 100, 40], rows: 4 }).length, 5, 'a stave: rows 4 → 5 lines');
  assert.equal(generate({ shape: 'grid', rect: [0, 0, 100, 40], rows: 4, cols: 10 }).length, 5 + 11);
  assert.equal(generate({ shape: 'rings', count: 5, radius: 50 }).length, 5);
  assert.ok(generate({ shape: 'lissajous', a: 3, b: 2 })[0].closed && !generate({ shape: 'lissajous', a: 3, b: 2.5 })[0].closed);
  const rose = generate({ shape: 'rose', n: 3, d: 1, radius: 10 })[0];
  assert.ok(rose.closed && rose.points.every((p) => Math.hypot(...p) <= 10 + 1e-9));
  assert.throws(() => generate({ shape: 'rose', n: 2.5 }), /integers/);
  const hc = generate({ shape: 'handCircle', radius: 50, overshoot: 0.15, seed: 3 })[0];
  const turn = hc.points.reduce((s, p, i) => (i ? s + Math.abs(Math.atan2(p[0] * hc.points[i - 1][1] - p[1] * hc.points[i - 1][0], p[0] * hc.points[i - 1][0] + p[1] * hc.points[i - 1][1])) : 0), 0);
  assert.ok(hc.layout === 'xyp' && turn > 2 * Math.PI * 1.1 && turn < 2 * Math.PI * 1.2, `the hand overshoots: ${(turn / Math.PI / 2).toFixed(3)} turns`);
  assert.notDeepEqual(generate({ shape: 'handCircle', seed: 3 }), generate({ shape: 'handCircle', seed: 4 }), 'another seed, another hand');
  // flow lines: deterministic per seed, none closer than test × spacing to another
  const fl = generate({ shape: 'flow', rect: [0, 0, 300, 200], spacing: 12, seed: 5 });
  assert.ok(fl.length > 10, `${fl.length} streamlines`);
  const pts = fl.flatMap((p, id) => p.points.map((q) => [q[0], q[1], id]));
  let close = Infinity;
  for (let i = 0; i < pts.length; i += 3) for (let j = 0; j < pts.length; j += 3) if (pts[i][2] !== pts[j][2]) close = Math.min(close, dist(pts[i], pts[j]));
  assert.ok(close >= 12 * 0.5 - 1e-6, `closest approach between lines ${close.toFixed(2)} ≥ ${12 * 0.5}`);
  assert.notDeepEqual(generate({ shape: 'flow', rect: [0, 0, 300, 200], seed: 6 }), fl);
  const sph = generate({ shape: 'sphere', radius: 2, meridians: 6, parallels: 3 });
  assert.ok(sph.length === 9 && sph.every((p) => p.layout === 'xyz' && p.points.every((q) => near(Math.hypot(...q), 2, 1e-9))), 'a wire globe on its sphere');
  assert.throws(() => generate({ shape: 'teapot' }), /unknown shape "teapot" \(known: line, circle/);
});

test('options: colours, transforms and errors that name the fix', () => {
  assert.deepEqual(rgba('#ffffff'), [1, 1, 1, 1]);
  assert.ok(near(rgba('#808080')[0], 0.2158605, 1e-6) && rgba('#ff000080')[3] === 128 / 255);
  assert.deepEqual(rgba([0.5, 0.25, 0]), [0.5, 0.25, 0, 1]);
  assert.throws(() => rgba('#12'), /bad colour/);
  const m = strokeTransform({ rotate: 90, origin: [10, 10] }, false);
  const x = m[0] * 20 + m[4] * 10 + m[12], y = m[1] * 20 + m[5] * 10 + m[13];
  assert.ok(near(x, 10, 1e-5) && near(y, 20, 1e-5), `rotate 90° about (10, 10) takes (20, 10) to (10, 20): ${x}, ${y}`);
  assert.equal(strokeTransform(null)[15], 1);
  assert.throws(() => buildStrokeGeometry({ paths: [[[0, 0], [1]]] }), /paths\[0\], point 1 needs at least \[x, y\]/);
  assert.throws(() => buildStrokeGeometry({ paths: [[[0, 0], [1, 'a']]] }), /non-number/);
  assert.throws(() => buildStrokeGeometry({ generate: [{ shape: 'flow', spacing: 0 }] }), /spacing and step must be positive/);
});
