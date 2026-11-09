// system/ribbon (type-as-matter-1, for arena-9600294): bands dragged along drawn paths and filled by their arc length:
// a text strip that rides the band like a brush and keeps its side of it, racetrack stripes, a colour tape, a colour.
// Each pixel asks the band's spine how far along it is (arc length) and how far across, signed (+ on the left of travel,
// where the letters' tops are). The spines are the gesture, fixed data: the WGSL is generated per document with them as
// a table and one block per band; each band's `draw` and `phase` stay live uniforms (drivers). DESIGN.md has the process.
//
// { "type": "ribbon", "strips": "@strips" (a layer holding the text strips; needed only by text bands),
//   "ribbons": [{ "path": [[x, y], …] | { "points": [[x, y], …], "smooth": "smooth" | "corners" | "linear", "tension": 0,
//                                          "tolerance": 0.25 (px from the curve: fewer spine points on long paths) },
//                 "width": 55 (px),
//                 "fill": "#hex" | [r, g, b] (linear)
//                       | { "strip": [x0, y0, x1, y1] (the strip's ink box in the strips layer), "period": px (>= its width),
//                           "height": 0.69 (cap height / band width), "ink": "#000", "paper": "#fff" }
//                       | { "stripes": [period px, duty 0..1], "ink": "#000", "paper": "#fff" }
//                       | { "ramp": ["#46f0ff", [0.22, "#fff"], …], "period": px (the ramp repeats along the band) },
//                 "draw": 1 (share of the spine drawn, 0..1: a driver draws it on), "phase": 0 (px the fill slides along),
//                 "ends": "butt" | "round" }, …] }
// Later bands draw over earlier ones. Pure parts (ribbonTables, ribbonWGSL) run in node: test.mjs.
import { pathCurve } from '../../../lib/engine/curves.js';   // pure; post.js (GPU) loads inside the factory

export const MAX_RIBBONS = 16;
export const MAX_POINTS = 4096;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const f = (v) => (Number.isInteger(v) ? `${v}.0` : `${+v.toFixed(5)}`);

// '#rrggbb' (sRGB) → linear; [r, g, b] is already linear (the document's convention)
export function linearRGB(v, where) {
  if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(isNum)) return v.slice(0, 3);
  const m = typeof v === 'string' && /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(v);
  if (!m) throw new Error(`ribbon: ${where} must be '#rrggbb' or [r, g, b] (linear), got ${JSON.stringify(v)}`);
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
}

// the spine as a polyline in the document's pixels
export function spine(path, where = 'path') {
  let pts;
  if (Array.isArray(path)) pts = pathCurve(path, { mode: 'smooth', tolerance: 0.25 });
  else if (path && typeof path === 'object' && Array.isArray(path.points)) {
    const mode = path.smooth ?? 'smooth';
    if (!['smooth', 'corners', 'linear', 'fit'].includes(mode)) throw new Error(`ribbon: ${where}.smooth must be smooth, corners, linear or fit, got "${mode}"`);
    const tol = path.tolerance ?? 0.25;   // px the polyline may stray from the curve: fewer spine points, a cheaper band
    if (!isNum(tol) || tol <= 0) throw new Error(`ribbon: ${where}.tolerance must be px > 0, got ${JSON.stringify(path.tolerance)}`);
    pts = pathCurve(path.points, { mode, tension: path.tension ?? 0, tolerance: tol });
  } else throw new Error(`ribbon: ${where} must be [[x, y], …] or { points, smooth, tension }, got ${JSON.stringify(path)?.slice(0, 80)}`);
  const out = pts.map((p) => [p[0], p[1]]).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-6);
  if (out.length < 2) throw new Error(`ribbon: ${where} needs at least two distinct points`);
  return out;
}

// the fill as data: { kind: 'color' | 'text' | 'stripes' | 'ramp', … } with linear colours
function fillOf(v, where) {
  if (v == null) return { kind: 'color', color: [1, 1, 1] };
  if (typeof v === 'string' || Array.isArray(v)) return { kind: 'color', color: linearRGB(v, where) };
  if (typeof v !== 'object') throw new Error(`ribbon: ${where} must be a colour, { strip }, { stripes } or { ramp }`);
  if (v.strip) {
    const b = v.strip;
    if (!Array.isArray(b) || b.length !== 4 || !b.every(isNum) || b[2] <= b[0] || b[3] <= b[1]) throw new Error(`ribbon: ${where}.strip must be the strip's ink box [x0, y0, x1, y1], got ${JSON.stringify(b)}`);
    const period = v.period ?? (b[2] - b[0]) * 1.08;
    if (!isNum(period) || period < b[2] - b[0]) throw new Error(`ribbon: ${where}.period must be px >= the strip's width ${b[2] - b[0]}, got ${JSON.stringify(v.period)}`);
    const height = v.height ?? 0.69;
    if (!isNum(height) || height <= 0 || height > 1) throw new Error(`ribbon: ${where}.height must be in (0, 1], got ${JSON.stringify(v.height)}`);
    return { kind: 'text', box: b, period, height, ink: linearRGB(v.ink ?? '#000000', `${where}.ink`), paper: linearRGB(v.paper ?? '#ffffff', `${where}.paper`) };
  }
  if (v.stripes) {
    const [period, duty] = v.stripes;
    if (!isNum(period) || period <= 0 || !isNum(duty) || duty <= 0 || duty >= 1) throw new Error(`ribbon: ${where}.stripes must be [period px > 0, duty in (0, 1)], got ${JSON.stringify(v.stripes)}`);
    return { kind: 'stripes', period, duty, ink: linearRGB(v.ink ?? '#000000', `${where}.ink`), paper: linearRGB(v.paper ?? '#ffffff', `${where}.paper`) };
  }
  if (v.ramp) {
    if (!Array.isArray(v.ramp) || v.ramp.length < 2 || v.ramp.length > 8) throw new Error(`ribbon: ${where}.ramp must list 2-8 stops`);
    const n = v.ramp.length;
    const stops = v.ramp.map((s, i) => (Array.isArray(s) && isNum(s[0]) ? [s[0], linearRGB(s[1], `${where}.ramp[${i}]`)] : [i / (n - 1), linearRGB(s, `${where}.ramp[${i}]`)]));
    for (let i = 1; i < n; i++) if (!(stops[i][0] >= stops[i - 1][0])) throw new Error(`ribbon: ${where}.ramp positions must rise from 0 to 1`);
    const period = v.period ?? 600;
    if (!isNum(period) || period <= 0) throw new Error(`ribbon: ${where}.period must be px > 0, got ${JSON.stringify(v.period)}`);
    return { kind: 'ramp', stops, period };
  }
  throw new Error(`ribbon: ${where} must be a colour, { strip }, { stripes } or { ramp }, got keys ${Object.keys(v).join(', ')}`);
}

// the spines as one table of (x, y, arc length) and each band's place in it (pure: no GPU)
export function ribbonTables(spec) {
  const list = spec?.ribbons;
  if (!Array.isArray(list) || !list.length) throw new Error('ribbon: "ribbons" must list one or more bands: [{ "path": [[x, y], …], "width": 40 }]');
  if (list.length > MAX_RIBBONS) throw new Error(`ribbon: ${list.length} bands, at most ${MAX_RIBBONS} in one system (use a second system)`);
  const pts = [], bands = [];
  list.forEach((r, i) => {
    const where = `ribbons[${i}]`;
    if (!r || typeof r !== 'object') throw new Error(`ribbon: ${where} must be an object with "path"`);
    const P = spine(r.path, `${where}.path`);
    const width = r.width ?? 40;
    if (!isNum(width) || width <= 0) throw new Error(`ribbon: ${where}.width must be px > 0, got ${JSON.stringify(r.width)}`);
    const ends = r.ends ?? 'butt';
    if (ends !== 'butt' && ends !== 'round') throw new Error(`ribbon: ${where}.ends must be butt or round, got "${ends}"`);
    const start = pts.length;
    let s = 0;
    P.forEach((p, k) => { if (k) s += Math.hypot(p[0] - P[k - 1][0], p[1] - P[k - 1][1]); pts.push([p[0], p[1], s]); });
    bands.push({ start, count: P.length, length: s, half: width / 2, ends, fill: fillOf(r.fill, `${where}.fill`) });
  });
  if (pts.length > MAX_POINTS) throw new Error(`ribbon: ${pts.length} spine points, at most ${MAX_POINTS} (fewer points per path, or a second system)`);
  return { pts, bands };
}

const v3 = (c) => `vec3f(${c.map(f).join(', ')})`;

// the fragment shader for these bands (pure)
export function ribbonWGSL(spec, tables = ribbonTables(spec)) {
  const { pts, bands } = tables;
  const text = bands.some((b) => b.fill.kind === 'text');
  if (text && (typeof spec.strips !== 'string' || spec.strips[0] !== '@')) throw new Error('ribbon: a text band needs "strips": "@layer" (the layer its strip is set into)');
  const out = [`// system/ribbon: ${bands.length} bands, ${pts.length} spine points (x, y, arc length)`,
    `var<private> RB_PTS: array<vec3f, ${pts.length}> = array<vec3f, ${pts.length}>(`,
    pts.map((p) => `  vec3f(${f(p[0])}, ${f(p[1])}, ${f(p[2])})`).join(',\n') + ');',
    `// nearest point of a band's spine drawn up to \`drawn\` px: (distance, signed distance, arc length, cut: 1 past a square end)
fn rb_near(start: u32, n: u32, drawn: f32, p: vec2f, butt: bool) -> vec4f {
  var best = 1e9; var bs = 0.0; var barc = 0.0; var cut = 0.0;
  for (var k = 0u; k < ${MAX_POINTS}u; k++) {
    if (k + 1u >= n) { break; }
    let a = RB_PTS[start + k];
    let b = RB_PTS[start + k + 1u];
    if (a.z >= drawn) { break; }
    var bb = b.xy; var bz = b.z;
    if (b.z > drawn) { bb = mix(a.xy, b.xy, (drawn - a.z) / max(b.z - a.z, 1e-4)); bz = drawn; }
    let ab = bb - a.xy;
    let tt = dot(p - a.xy, ab) / max(dot(ab, ab), 1e-6);
    let tc = clamp(tt, 0.0, 1.0);
    let d = length(p - (a.xy + ab * tc));
    if (d < best) {
      best = d;
      let z = ab.x * (p.y - a.y) - ab.y * (p.x - a.x);
      bs = select(-d, d, z < 0.0);                       // + on the left of travel (y down): the letters' tops
      barc = a.z + (bz - a.z) * tc;
      cut = select(0.0, 1.0, butt && ((k == 0u && tt < 0.0) || ((bz >= drawn - 1e-3 || k + 2u >= n) && tt > 1.0)));
    }
  }
  return vec4f(best, bs, barc, cut);
}`];
  if (text) out.push(`// a text strip set into the strips layer, read at (arc, s): its cap height fills \`height\` of the band, repeated every period
fn rb_strip(arc: f32, s: f32, half: f32, box: vec4f, period: f32, height: f32) -> f32 {
  let k = (2.0 * half * height) / (box.w - box.y);
  let u = fract(arc / (period * k)) * period;
  let x = box.x - 0.5 * (period - (box.z - box.x)) + u;
  let y = 0.5 * (box.y + box.w) - s / k;
  let inside = x >= box.x - 2.0 && x <= box.z + 2.0 && y >= box.y - 2.0 && y <= box.w + 2.0;
  let a = textureSampleLevel(strips, linear, vec2f(x, y) / vec2f(textureDimensions(strips)), 0.0).a;
  return select(0.0, a, inside);
}`);
  bands.forEach((b, i) => {
    if (b.fill.kind !== 'ramp') return;
    const st = b.fill.stops;
    const body = st.slice(1).map((s, j) => `  if (x >= ${f(st[j][0])} && x <= ${f(s[0])}) { c = mix(${v3(st[j][1])}, ${v3(s[1])}, (x - ${f(st[j][0])}) / ${f(Math.max(s[0] - st[j][0], 1e-4))}); }`).join('\n');
    out.push(`fn rb_ramp${i}(u: f32) -> vec3f {\n  let x = fract(u);\n  var c = ${v3(st[0][1])};\n${body}\n  if (x > ${f(st[st.length - 1][0])}) { c = ${v3(st[st.length - 1][1])}; }\n  return c;\n}`);
  });
  const blocks = bands.map((b, i) => {
    const F = b.fill;
    const arc = `h.z + U.phase${i}`;
    const col = F.kind === 'color' ? v3(F.color)
      : F.kind === 'text' ? `mix(${v3(F.paper)}, ${v3(F.ink)}, rb_strip(${arc}, h.y, ${f(b.half)}, vec4f(${F.box.map(f).join(', ')}), ${f(F.period)}, ${f(F.height)}))`
      : F.kind === 'stripes' ? `mix(${v3(F.paper)}, ${v3(F.ink)}, clamp(${f(0.5 * F.duty * F.period)} - abs(fract((h.y + ${f(b.half)}) / ${f(F.period)}) - ${f(0.5 * F.duty)}) * ${f(F.period)} + 0.5, 0.0, 1.0))`
      : `rb_ramp${i}((${arc}) / ${f(F.period)})`;
    return `  {   // band ${i}: ${F.kind}
    let drawn = ${f(b.length)} * clamp(U.draw${i}, 0.0, 1.0);
    if (drawn > 0.5) {
      let h = rb_near(${b.start}u, ${b.count}u, drawn, p, ${b.ends === 'butt'});
      if (h.x <= ${f(b.half + 1)} && h.w < 0.5) {
        let cov = clamp(${f(b.half)} - h.x + 0.5, 0.0, 1.0);
        let col = ${col};
        out = vec4f(col * cov, cov) + out * (1.0 - cov);
      }
    }
  }`;
  });
  out.push(`@fragment fn fs(i: VSOut) -> @location(0) vec4f {\n  let p = i.pos.xy;\n  var out = vec4f(0.0);\n${blocks.join('\n')}\n  return out;\n}`);
  return out.join('\n');
}

// the live numbers: one draw share and one phase per band (drivers resolve them every frame)
export function ribbonParams(spec, n) {
  const params = {};
  for (let i = 0; i < n; i++) {
    const r = spec.ribbons?.[i] ?? {};
    const d = r.draw ?? 1, ph = r.phase ?? 0;
    if (!isNum(d)) throw new Error(`ribbon: ribbons[${i}].draw must be a share 0..1 (or a driver), got ${JSON.stringify(r.draw)}`);
    if (!isNum(ph)) throw new Error(`ribbon: ribbons[${i}].phase must be px (or a driver), got ${JSON.stringify(r.phase)}`);
    params[`draw${i}`] = d;
    params[`phase${i}`] = ph;
  }
  return params;
}

export default {
  name: 'system/ribbon',
  systems: {
    // (ctx, spec, { name }) → a full-screen pass drawing the bands; spines, widths and fills are set once (the WGSL is
    // generated from them), each band's draw and phase stay live
    async ribbon(ctx, spec, { name }) {
      const { screenPass } = await import('../../../lib/engine/post.js');
      const tables = ribbonTables(spec);
      const fs = ribbonWGSL(spec, tables);
      const n = tables.bands.length;
      let params = ribbonParams(spec, n);
      return {
        set(live) { if (live && Array.isArray(live.ribbons)) params = ribbonParams(live, n); },
        render(graph, { target, load, clear, ref }) {
          const inputs = {};
          if (fs.includes('rb_strip(')) inputs.strips = ref(spec.strips.slice(1));
          // the bands are premultiplied colour laid over what is there (the background too, when they draw first)
          screenPass(graph, { name, out: target, inputs, params, fs, load, clear, blend: spec.blend ?? 'premultiplied' });
        },
        describe: () => ({ type: 'ribbon', bands: n, points: tables.pts.length, lengths: tables.bands.map((b) => +b.length.toFixed(1)) }),
      };
    },
  },
};
