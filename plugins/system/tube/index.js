// system/tube (op-warp-2, for arena-549724): a tube along a closed 3D path as a sweep of spheres, drawn flat in one pass.
// Under an orthographic view the sweep's picture is the union of discs round the projected centre line, so each pixel
// asks the path's samples which disc covers it and which covering sphere's front is nearest the eye; that point's
// angle round the tube (in a frame riding along the path) chooses the stripes. DESIGN.md has the process.
//
// { "type": "tube",   (the document's "plugins": ["system/tube"])
//   "path": { "knot": "trefoil", "size": 65, "depth": 50 }            (sin t + 2 sin 2t, cos t - 2 cos 2t, -sin 3t) x size,
//                                                                       z x depth (a negative depth mirrors the crossings)
//         | { "knot": "torus", "p": 2, "q": 3, "ring": 140, "lobe": 60 } ((ring + lobe cos qt) cos pt, ... sin pt, lobe sin qt)
//         | { "points": [[x, y, z], ...] }                              a closed Catmull-Rom through 4..64 points, px
//   "samples": 720 (along the path, 16..2048),  "center": [x, y] (px: where the path's origin sits),  "radius": px,
//   "spin": deg (about the view axis), "tilt": deg (about the picture's horizontal), "wobble": deg (tilt swings once a loop),
//   "fill": "#000000",
//   "stripes": { "count": 5, "width": 0.09 (share of the spacing), "roll": 1 (spacings a loop), "twist": 0 (turns a
//                circuit), "offset": 0 (share of the spacing), "color": "#ffffff" }   (or omit / null: plain tube),
//   "edge": 1 (px of the antialiasing ramp), "blend": "premultiplied" }
// Draws over what came before (premultiplied): a field drawn earlier is hidden behind the tube and shows through its
// loops. Pure parts run in node: test.mjs.

export const MAX_SAMPLES = 2048;
export const MAX_POINTS = 64;
export const KNOTS = ['trefoil', 'torus'];
const D2R = Math.PI / 180;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const f = (v) => (Number.isInteger(v) ? `${v}.0` : `${+v.toFixed(6)}`);

// '#rrggbb' (sRGB) → linear; [r, g, b] is already linear (the document's convention)
export function linearRGB(v, where) {
  if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(isNum)) return v.slice(0, 3);
  const m = typeof v === 'string' && /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(v);
  if (!m) throw new Error(`tube: ${where} must be '#rrggbb' or [r, g, b] (linear), got ${JSON.stringify(v)}`);
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
}

// the path as WGSL: tb_path(s) and tb_tangent(s) in model space, s in [0, TAU) once round (pure)
export function pathWGSL(path) {
  const p = path ?? {};
  if (p.points != null) {
    const pts = p.points;
    if (!Array.isArray(pts) || pts.length < 4 || pts.length > MAX_POINTS) throw new Error(`tube: path.points must list 4..${MAX_POINTS} points [x, y, z], got ${Array.isArray(pts) ? pts.length : JSON.stringify(pts)}`);
    for (const q of pts) if (!Array.isArray(q) || q.length < 2 || q.length > 3 || !q.every(isNum)) throw new Error(`tube: each path point must be [x, y] or [x, y, z] px, got ${JSON.stringify(q)}`);
    const M = pts.length;
    const arr = pts.map((q) => `vec3f(${f(q[0])}, ${f(q[1])}, ${f(q[2] ?? 0)})`).join(', ');
    return {
      kind: `points (${M}, closed Catmull-Rom)`,
      wgsl: `var<private> TB_C: array<vec3f, ${M}> = array<vec3f, ${M}>(${arr});
fn tb_seg(s: f32) -> vec2f {
  let u = fract(s / TAU) * ${f(M)};
  let k = floor(u);
  return vec2f(k, u - k);
}
fn tb_ctrl(k: i32) -> vec3f { return TB_C[u32(((k % ${M}) + ${M}) % ${M})]; }
fn tb_path(s: f32) -> vec3f {
  let g = tb_seg(s); let k = i32(g.x); let t = g.y;
  let p0 = tb_ctrl(k - 1); let p1 = tb_ctrl(k); let p2 = tb_ctrl(k + 1); let p3 = tb_ctrl(k + 2);
  return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t * t + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t * t * t);
}
fn tb_tangent(s: f32) -> vec3f {
  let g = tb_seg(s); let k = i32(g.x); let t = g.y;
  let p0 = tb_ctrl(k - 1); let p1 = tb_ctrl(k); let p2 = tb_ctrl(k + 1); let p3 = tb_ctrl(k + 2);
  return 0.5 * ((-p0 + p2) + 2.0 * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t + 3.0 * (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t * t);
}`,
    };
  }
  const knot = p.knot ?? 'trefoil';
  if (!KNOTS.includes(knot)) throw new Error(`tube: path.knot must be one of ${KNOTS.join(', ')} (or give path.points), got "${knot}"`);
  if (knot === 'trefoil') {
    const size = p.size ?? 60, depth = p.depth ?? 40;
    if (!isNum(size) || size <= 0 || !isNum(depth)) throw new Error(`tube: a trefoil needs size > 0 and a depth (px), got ${JSON.stringify(p)}`);
    return {
      kind: `trefoil (size ${size}, depth ${depth})`,
      wgsl: `fn tb_path(s: f32) -> vec3f { return vec3f(${f(size)} * (sin(s) + 2.0 * sin(2.0 * s)), ${f(size)} * (cos(s) - 2.0 * cos(2.0 * s)), ${f(-depth)} * sin(3.0 * s)); }
fn tb_tangent(s: f32) -> vec3f { return vec3f(${f(size)} * (cos(s) + 4.0 * cos(2.0 * s)), ${f(size)} * (-sin(s) + 4.0 * sin(2.0 * s)), ${f(-3 * depth)} * cos(3.0 * s)); }`,
    };
  }
  const P = p.p ?? 2, Q = p.q ?? 3, ring = p.ring ?? 120, lobe = p.lobe ?? 50;
  if (![P, Q].every((v) => Number.isInteger(v) && v >= 1 && v <= 16)) throw new Error(`tube: a torus knot needs whole p and q in 1..16, got p ${JSON.stringify(P)}, q ${JSON.stringify(Q)}`);
  if (!isNum(ring) || !isNum(lobe) || ring <= 0) throw new Error(`tube: a torus knot needs ring > 0 and lobe (px), got ${JSON.stringify(p)}`);
  return {
    kind: `torus (${P}, ${Q}), ring ${ring}, lobe ${lobe}`,
    wgsl: `fn tb_path(s: f32) -> vec3f { let r = ${f(ring)} + ${f(lobe)} * cos(${f(Q)} * s); return vec3f(r * cos(${f(P)} * s), r * sin(${f(P)} * s), ${f(lobe)} * sin(${f(Q)} * s)); }
fn tb_tangent(s: f32) -> vec3f {
  let r = ${f(ring)} + ${f(lobe)} * cos(${f(Q)} * s); let dr = ${f(-Q * lobe)} * sin(${f(Q)} * s);
  return vec3f(dr * cos(${f(P)} * s) - ${f(P)} * r * sin(${f(P)} * s), dr * sin(${f(P)} * s) + ${f(P)} * r * cos(${f(P)} * s), ${f(Q * lobe)} * cos(${f(Q)} * s));
}`,
  };
}

// the fragment shader for this tube (pure)
export function tubeWGSL(spec) {
  const n = spec.samples ?? 720;
  if (!Number.isInteger(n) || n < 16 || n > MAX_SAMPLES) throw new Error(`tube: samples must be a whole number in 16..${MAX_SAMPLES}, got ${JSON.stringify(spec.samples)}`);
  const path = pathWGSL(spec.path);
  return `// system/tube: ${n} samples along ${path.kind}
${path.wgsl}
fn tb_view(p: vec3f) -> vec3f {
  let cs = cos(U.spin); let sn = sin(U.spin);
  let q = vec3f(p.x * cs - p.y * sn, p.x * sn + p.y * cs, p.z);
  let tl = U.tilt + U.wobble * sin(TAU * F.phase);
  let ct = cos(tl); let st = sin(tl);
  return vec3f(q.x, q.y * ct - q.z * st, q.y * st + q.z * ct);
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy - U.center;
  let r = U.radius;
  var dmin = 1e9;
  var zbest = -1e9;
  var sbest = 0.0;
  for (var k = 0u; k < ${n}u; k = k + 1u) {
    let s = TAU * f32(k) / ${f(n)};
    let q = tb_view(tb_path(s));
    let d = length(p - q.xy);
    dmin = min(dmin, d);
    if (d < r) {
      let zf = q.z + sqrt(r * r - d * d);
      if (zf > zbest) { zbest = zf; sbest = s; }
    }
  }
  let cover = clamp(0.5 - (dmin - r) / max(U.edge, 1e-3), 0.0, 1.0);
  // the stripes, computed everywhere (derivatives need uniform control flow) and kept where a sphere was hit
  let hit = select(0.0, 1.0, zbest > -1e8);
  let C = tb_view(tb_path(sbest));
  let T = normalize(tb_view(tb_tangent(sbest)));
  let up = tb_view(vec3f(0.0, 0.0, 1.0));
  var e1 = cross(T, up);
  e1 = e1 / max(length(e1), 1e-5);
  let e2 = cross(T, e1);
  let P = vec3f(p, select(C.z, zbest, zbest > -1e8));
  var nn = P - C - vec3f(0.0, 0.0, 0.001);
  nn = nn - dot(nn, T) * T;
  nn = nn / max(length(nn), 1e-5);
  let q1 = (atan2(dot(nn, e2), dot(nn, e1)) - U.twist * sbest) * U.count / TAU - U.roll * F.phase - U.offset;
  // the same coordinate with its seam on the other side, for a derivative without the jump
  let q2 = (atan2(-dot(nn, e2), -dot(nn, e1)) + PI - U.twist * sbest) * U.count / TAU - U.roll * F.phase - U.offset;
  let g = min(min(length(vec2f(dpdx(q1), dpdy(q1))), length(vec2f(dpdx(q2), dpdy(q2)))), 0.35);
  let fq = fract(q1);
  let du = min(fq, 1.0 - fq);
  let stripe = clamp(0.5 - (du - 0.5 * U.width) / max(g, 1e-4), 0.0, 1.0) * hit * U.striped;
  let col = mix(U.fill, U.stripe, stripe);
  return vec4f(col * cover, cover);
}`;
}

// the live numbers (drivers resolve them every frame): placement, view, colours, stripes
export function tubeParams(spec) {
  const c = spec.center ?? [0, 0];
  if (!Array.isArray(c) || c.length !== 2 || !c.every(isNum)) throw new Error(`tube: center must be [x, y] px, got ${JSON.stringify(spec.center)}`);
  const radius = spec.radius ?? 20;
  if (!isNum(radius) || radius <= 0) throw new Error(`tube: radius must be px > 0, got ${JSON.stringify(spec.radius)}`);
  const edge = spec.edge ?? 1;
  if (!isNum(edge) || edge <= 0) throw new Error(`tube: edge must be px > 0, got ${JSON.stringify(spec.edge)}`);
  for (const k of ['spin', 'tilt', 'wobble']) if (spec[k] != null && !isNum(spec[k])) throw new Error(`tube: ${k} must be degrees, got ${JSON.stringify(spec[k])}`);
  const st = spec.stripes ?? null;
  if (st != null && (typeof st !== 'object' || Array.isArray(st))) throw new Error(`tube: stripes must be { count, width, roll, twist, offset, color } or null, got ${JSON.stringify(st)}`);
  const s = st ?? {};
  const count = s.count ?? 3, width = s.width ?? 0.1;
  if (!Number.isInteger(count) || count < 0 || count > 64) throw new Error(`tube: stripes.count must be a whole number 0..64, got ${JSON.stringify(s.count)}`);
  if (!isNum(width) || width <= 0 || width >= 1) throw new Error(`tube: stripes.width is a share of the spacing in (0, 1), got ${JSON.stringify(s.width)}`);
  for (const k of ['roll', 'twist', 'offset']) if (s[k] != null && !isNum(s[k])) throw new Error(`tube: stripes.${k} must be a number, got ${JSON.stringify(s[k])}`);
  return {
    center: c, radius, edge,
    spin: (spec.spin ?? 0) * D2R, tilt: (spec.tilt ?? 0) * D2R, wobble: (spec.wobble ?? 0) * D2R,
    fill: linearRGB(spec.fill ?? '#000000', 'fill'), stripe: linearRGB(s.color ?? '#ffffff', 'stripes.color'),
    count, width, roll: s.roll ?? 0, twist: s.twist ?? 0, offset: s.offset ?? 0, striped: st && count > 0 ? 1 : 0,
  };
}

export default {
  name: 'system/tube',
  systems: {
    // (ctx, spec, { name }) → one full-screen pass; the path is set once (the WGSL is generated from it), the placement,
    // view, colours and stripes stay live
    async tube(ctx, spec, { name }) {
      const { screenPass } = await import('../../../lib/engine/post.js');
      const fs = tubeWGSL(spec);
      let params = tubeParams(spec);
      return {
        set(live) { if (live) params = tubeParams({ ...spec, ...live }); },
        render(graph, { target, load, clear }) {
          screenPass(graph, { name, out: target, inputs: {}, params, fs, load, clear, blend: spec.blend ?? 'premultiplied' });
        },
        describe: () => ({ type: 'tube', samples: spec.samples ?? 720, path: spec.path?.points ? 'points' : spec.path?.knot ?? 'trefoil', stripes: params.count }),
        destroy() {},
      };
    },
  },
};
