// The path tracer: the picture as light transport, from first principles. Rays leave the camera, find the skin
// through the BVH, and at each hit the lacquer scatters them; the studio is rectangles of light at real places in the
// room, so a face sees a light only where the light is, highlights move across a face as the angle changes, the Y
// shadows and reflects itself, and every gradient is the physics, not an aimed softbox.
//
//   the lacquer      two layers: a clear coat (GGX, F0 0.04, near mirror) over a glossy black base (GGX, wider, a
//                    little F0) and a whisper of diffuse; each lobe importance-sampled by its normal distribution
//   direct light     next-event estimation: a point sampled on a light, a shadow ray, and multiple importance sampling
//                    (power heuristic, Veach 1997) against the lacquer's own sampling, so small bright lights and broad
//                    glossy reflections are both clean
//   the camera       a pinhole with a jittered box filter per sample (the anti-aliasing is the sampling)
//   the room         black; a primary ray that misses shows the backdrop gradient
// One sample per pixel per dispatch, accumulated (sum and count) in a buffer; resolve divides.
//
// Everything is in the object's own frame: the BVH never moves; the camera and the lights are brought into it.

export const LIGHT_FLOATS = 20;   // centre(4) u(4) v(4) n(4) emission(4) per light

// the lights' WGSL, unrolled (a handful of lights: one block each, no loop over them)
function lightBlocks(n) {
  let sample = '', hit = '';
  for (let k = 0; k < n; k++) {
    sample += `      if (li == ${k}u) { ls = light_sample(${k}u, x, xi); }\n`;
    hit += `  { let h = light_hit(${k}u, o, d, tmax); if (h.t < best.t) { best = h; } }\n`;
  }
  return { sample, hit };
}

// The R8 low-discrepancy sequence (Roberts 2018: the generalised golden ratio, φ the root of x⁹ = x + 1, αᵢ = φ⁻ⁱ) as
// 32-bit fixed-point steps: sample k of a pixel takes (k · αᵢ + its own shift) in each of the first bounce's 8
// dimensions, so the samples of a pixel spread evenly over the pixel, the lights and the lobes instead of clumping
export function r8Steps() {
  let x = 2;
  for (let i = 0; i < 64; i++) x = Math.pow(1 + x, 1 / 9);
  return Array.from({ length: 8 }, (_, i) => Math.floor(((Math.pow(1 / x, i + 1)) % 1) * 4294967296) >>> 0);
}

// metal: true (Hero 3, the phone) adds a second material, a polished metal (one GGX lobe, a coloured F0 in U.metal.rgb,
// roughness U.metal.w), chosen per triangle by TRIS[i].w (0 the lacquer, 1 the metal; the piece writes material ids
// there in place of bvh.js's original-index slot, which nothing else reads). Without it the code is exactly as before.
//
// gloss: N (the YASCuts pole) adds the gloss layer (projects/yascuts-pole/gloss.wgsl.js, passed in as `glossWGSL`): a
// clear coat over a coloured body, N bodies in U.pal; a triangle with material 2 + k wears body k.
// wall: true adds a wall the object does not carry with it: a plane in U.wall (its normal and offset, brought into the
// object's frame each frame like the camera and the lights), one-sided, wearing the palette's last body. The object
// can then move and turn in front of it and throw its shadow on it.
// ptLayout() gives the float offsets of those optional uniforms.
export function ptLayout({ metal = false, gloss = 0, wall = false } = {}) {
  let at = 40; const o = {};
  if (metal) { o.metal = at; at += 4; }
  if (gloss) { o.pal = at; at += gloss * 4; }
  if (wall) { o.wall = at; at += 4; }
  return { ...o, floats: at, bytes: Math.ceil(at * 4 / 16) * 16 };
}

export function tracerWGSL({ lights, metal = false, gloss = 0, wall = false, glossWGSL = '' }) {
  const n = lights;
  const A = r8Steps().map((a) => `${a}u`);
  const { sample, hit } = lightBlocks(n);
  const M = (s) => (metal ? s : '');
  const G = (s) => (gloss ? s : '');
  const Wl = (s) => (wall ? s : '');
  if (wall && !gloss) throw new Error('tracer: a wall wears a gloss body, so wall needs gloss');
  return /* wgsl */ `
struct PT {
  camO: vec4f, camF: vec4f, camR: vec4f, camU: vec4f,      // object-space camera: origin, forward, right · tan(fx), up · tan(fy)
  size: vec4u,                                             // width, height, frame seed, max depth
  coat: vec4f,                                             // roughness, F0, -, clamp (firefly ceiling per sample)
  base: vec4f,                                             // roughness, F0, diffuse albedo, -
  tint: vec4f,                                             // base tint rgb, nLights
  bgL: vec4f, bgR: vec4f,                                  // backdrop: left and right colours, w = curve
${M('  metal: vec4f,                                            // the metal: F0 rgb, roughness\n')}${G(`  pal: array<vec4f, ${gloss}>,                                // the gloss layer's bodies: pigment rgb, w 1 coated / 0 bare\n`)}${Wl('  wall: vec4f,                                             // the wall: its normal and offset (n · x = w), object frame\n')}};
@group(0) @binding(0) var<uniform> U: PT;
@group(0) @binding(1) var<storage, read> V: array<f32>;
@group(0) @binding(2) var<storage, read> NODES: array<vec4f>;
@group(0) @binding(3) var<storage, read> TRIS: array<vec4u>;
@group(0) @binding(4) var<storage, read> LIGHTS: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> ACC: array<vec4f>;

const PI: f32 = 3.14159265358979;
const NLIGHTS: u32 = ${n}u;

// --- random numbers: PCG, one stream per pixel and sample -------------------------------------------------
var<private> rng: u32;
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn rnd() -> f32 { rng = pcg(rng); return f32(rng >> 8u) * (1.0 / 16777216.0); }
// the first bounce's numbers: the R8 point of this sample, shifted per pixel, frame and dimension (Cranley–Patterson);
// deeper bounces use plain random numbers (their light is a small part of a pixel)
var<private> ldK: u32;
var<private> ldSeed: u32;
fn ld(d: u32, a: u32) -> f32 { let x = ldK * a + pcg(ldSeed + d * 0x9e3779b9u); return f32(x >> 8u) * (1.0 / 16777216.0); }
fn dim(depth: u32, d: u32, a: u32) -> f32 { if (depth == 0u) { return ld(d, a); } return rnd(); }

// --- the skin ------------------------------------------------------------------------------------------
fn vpos(i: u32) -> vec3f { let b = i * 8u; return vec3f(V[b], V[b + 1u], V[b + 2u]); }
fn vnrm(i: u32) -> vec3f { let b = i * 8u; return vec3f(V[b + 3u], V[b + 4u], V[b + 5u]); }

struct Hit { t: f32, tri: u32, u: f32, v: f32 };
// the nearest hit along o + t d in (tmin, tmax): one loop, a stack of node indices, leaves tested one triangle per
// iteration (the loop never nests: a leaf sets a range and the next iterations walk it)
fn trace(o: vec3f, d: vec3f, tmax: f32) -> Hit {
  var best: Hit; best.t = tmax; best.tri = 0xffffffffu;
  let inv = 1.0 / select(d, vec3f(1e-20), abs(d) < vec3f(1e-20));
  var stack: array<u32, 48>;
  var sp = 1u; stack[0] = 0u;
  var triCur = 0u; var triEnd = 0u;
  for (var guard = 0u; guard < 100000u; guard++) {
    if (triCur < triEnd) {
      let tr = TRIS[triCur];
      let a = vpos(tr.x); let e1 = vpos(tr.y) - a; let e2 = vpos(tr.z) - a;
      let p = cross(d, e2); let det = dot(e1, p);
      if (abs(det) > 1e-14) {
        let id = 1.0 / det; let s = o - a;
        let u = dot(s, p) * id;
        let q = cross(s, e1);
        let v = dot(d, q) * id;
        let t = dot(e2, q) * id;
        if (u >= 0.0 && v >= 0.0 && u + v <= 1.0 && t > 1e-5 && t < best.t) { best.t = t; best.tri = triCur; best.u = u; best.v = v; }
      }
      triCur++;
      continue;
    }
    if (sp == 0u) { break; }
    sp--; let ni = stack[sp];
    let lo = NODES[ni * 2u]; let hi = NODES[ni * 2u + 1u];
    let t0 = (lo.xyz - o) * inv; let t1 = (hi.xyz - o) * inv;
    let tn = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z));
    let tf = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z));
    if (tn > tf || tf < 0.0 || tn > best.t) { continue; }
    let a = bitcast<u32>(lo.w); let cnt = bitcast<u32>(hi.w);
    if (cnt > 0u) { triCur = a; triEnd = a + cnt; }
    else if (sp + 2u <= 48u) { stack[sp] = a; stack[sp + 1u] = ni + 1u; sp += 2u; }
  }
  return best;
}

// --- the lights: rectangles, one-sided, a soft-edged and graded emission across them -----------------------
struct LightHit { t: f32, L: vec3f, pdfA: f32 };
fn light_emit(k: u32, s: f32, t: f32) -> vec3f {
  let e = LIGHTS[k * 5u + 4u];                         // rgb, edge softness
  let g = LIGHTS[k * 5u + 1u].w; let g2 = LIGHTS[k * 5u + 2u].w;   // ramp across s: from g at s = −1 to g2 at s = +1
  let soft = max(e.w, 1e-3);
  let edge = (1.0 - smoothstep(1.0 - soft, 1.0, abs(s))) * (1.0 - smoothstep(1.0 - soft, 1.0, abs(t)));
  return e.rgb * edge * mix(g, g2, s * 0.5 + 0.5);
}
fn light_hit(k: u32, o: vec3f, d: vec3f, tmax: f32) -> LightHit {
  var h: LightHit; h.t = tmax;
  let c = LIGHTS[k * 5u].xyz; let u = LIGHTS[k * 5u + 1u].xyz; let v = LIGHTS[k * 5u + 2u].xyz; let n = LIGHTS[k * 5u + 3u].xyz;
  let dn = dot(d, n);
  if (dn >= 0.0) { return h; }                         // one-sided: light leaves along n
  let t = dot(c - o, n) / dn;
  if (t <= 1e-4 || t >= tmax) { return h; }
  let p = o + d * t - c;
  let s = dot(p, u) / dot(u, u); let w = dot(p, v) / dot(v, v);
  if (abs(s) > 1.0 || abs(w) > 1.0) { return h; }
  h.t = t; h.L = light_emit(k, s, w);
  let area = 4.0 * length(u) * length(v);
  h.pdfA = t * t / (max(-dn, 1e-6) * area);           // solid-angle pdf of picking this point by area sampling
  return h;
}
fn lights_hit(o: vec3f, d: vec3f, tmax: f32) -> LightHit {
  var best: LightHit; best.t = tmax; best.L = vec3f(0.0); best.pdfA = 0.0;
${hit}  return best;
}
struct LightSample { wi: vec3f, dist: f32, L: vec3f, pdf: f32 };
fn light_sample(k: u32, x: vec3f, xi: vec2f) -> LightSample {
  var ls: LightSample; ls.pdf = 0.0;
  let c = LIGHTS[k * 5u].xyz; let u = LIGHTS[k * 5u + 1u].xyz; let v = LIGHTS[k * 5u + 2u].xyz; let n = LIGHTS[k * 5u + 3u].xyz;
  let s = xi.x * 2.0 - 1.0; let w = xi.y * 2.0 - 1.0;
  let p = c + u * s + v * w;
  let dv = p - x; let d2 = dot(dv, dv); let dist = sqrt(d2);
  let wi = dv / dist;
  let cl = dot(n, -wi);
  if (cl <= 0.0) { return ls; }
  let area = 4.0 * length(u) * length(v);
  ls.wi = wi; ls.dist = dist; ls.L = light_emit(k, s, w);
  ls.pdf = d2 / (cl * area) / f32(NLIGHTS);
  return ls;
}

// --- the lacquer -----------------------------------------------------------------------------------------
fn ggx_d(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
fn smith_g1(nx: f32, a: f32) -> f32 { let a2 = a * a; return 2.0 * nx / (nx + sqrt(a2 + (1.0 - a2) * nx * nx)); }
fn schlick(f0: f32, c: f32) -> f32 { return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
// one specular lobe: f · (n·l)
fn spec_lobe(n: vec3f, wo: vec3f, wi: vec3f, a: f32, f0: f32) -> f32 {
  let nl = dot(n, wi); let nv = dot(n, wo);
  if (nl <= 0.0 || nv <= 0.0) { return 0.0; }
  let h = normalize(wo + wi);
  return ggx_d(max(dot(n, h), 0.0), a) * smith_g1(nv, a) * smith_g1(nl, a) * schlick(f0, dot(wo, h)) / (4.0 * nv);
}
fn lobe_pdf(n: vec3f, wo: vec3f, wi: vec3f, a: f32) -> f32 {
  let h = normalize(wo + wi);
  return ggx_d(max(dot(n, h), 0.0), a) * max(dot(n, h), 0.0) / (4.0 * max(dot(wo, h), 1e-6));
}
${metal || gloss ? 'var<private> curMat: u32;   // the material of the surface being shaded\n' : ''}${G(`fn gloss_pal(k: u32) -> vec4f { return U.pal[k]; }
fn gloss_coat() -> vec2f { return U.coat.xy; }
${glossWGSL}`)}${M(`// the metal: one GGX lobe, Schlick per channel
fn metal_a() -> f32 { return max(U.metal.w * U.metal.w, 0.0008); }
fn metal_f(n: vec3f, wo: vec3f, wi: vec3f) -> vec3f {
  let nl = dot(n, wi); let nv = dot(n, wo);
  if (nl <= 0.0 || nv <= 0.0) { return vec3f(0.0); }
  let h = normalize(wo + wi); let a = metal_a();
  let c = pow(1.0 - clamp(dot(wo, h), 0.0, 1.0), 5.0);
  let F = U.metal.rgb + (vec3f(1.0) - U.metal.rgb) * c;
  return F * (ggx_d(max(dot(n, h), 0.0), a) * smith_g1(nv, a) * smith_g1(nl, a) / (4.0 * nv));
}
`)}// the whole lacquer: f · (n·l), rgb
fn bsdf(n: vec3f, wo: vec3f, wi: vec3f) -> vec3f {
  let nl = dot(n, wi);
  if (nl <= 0.0 || dot(n, wo) <= 0.0) { return vec3f(0.0); }
${M('  if (curMat == 1u) { return metal_f(n, wo, wi); }\n')}${G('  if (curMat >= 2u) { return gloss_f(curMat - 2u, n, wo, wi); }\n')}
  let ac = max(U.coat.x * U.coat.x, 0.0008); let ab = max(U.base.x * U.base.x, 0.0008);
  let coat = spec_lobe(n, wo, wi, ac, U.coat.y);
  let through = (1.0 - schlick(U.coat.y, dot(n, wo))) * (1.0 - schlick(U.coat.y, nl));
  let base = spec_lobe(n, wo, wi, ab, U.base.y) * U.tint.rgb;
  let diff = vec3f(U.base.z / PI * nl);
  return vec3f(coat) + through * (base + diff);
}
const P_COAT: f32 = 0.45; const P_BASE: f32 = 0.45;    // the rest: diffuse
fn bsdf_pdf(n: vec3f, wo: vec3f, wi: vec3f) -> f32 {
  let nl = dot(n, wi);
  if (nl <= 0.0) { return 0.0; }
${M('  if (curMat == 1u) { return lobe_pdf(n, wo, wi, metal_a()); }\n')}${G('  if (curMat >= 2u) { return gloss_pdf(curMat - 2u, n, wo, wi); }\n')}  let ac = max(U.coat.x * U.coat.x, 0.0008); let ab = max(U.base.x * U.base.x, 0.0008);
  return P_COAT * lobe_pdf(n, wo, wi, ac) + P_BASE * lobe_pdf(n, wo, wi, ab) + (1.0 - P_COAT - P_BASE) * nl / PI;
}
fn basis(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn sample_bsdf(n: vec3f, wo: vec3f, pick: f32, xi: vec2f) -> vec3f {
  let B = basis(n);
${G('  if (curMat >= 2u) { return gloss_sample(curMat - 2u, B, wo, pick, xi); }\n')}  if (${metal ? 'curMat == 1u || ' : ''}pick < P_COAT + P_BASE) {
    ${metal ? 'var' : 'let'} a = select(max(U.base.x * U.base.x, 0.0008), max(U.coat.x * U.coat.x, 0.0008), pick < P_COAT);
${M('    if (curMat == 1u) { a = metal_a(); }\n')}
    let phi = 2.0 * PI * xi.x;
    let ct = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y)); let st = sqrt(max(1.0 - ct * ct, 0.0));
    let h = B * vec3f(st * cos(phi), st * sin(phi), ct);
    return reflect(-wo, h);
  }
  let r = sqrt(xi.x); let phi = 2.0 * PI * xi.y;
  return B * vec3f(r * cos(phi), r * sin(phi), sqrt(max(1.0 - xi.x, 0.0)));
}

// direct light from one sampled point on a light: the lacquer's response, the shadow ray, and the power-heuristic
// weight against the lacquer's own sampling (pdfL: the light point's solid-angle pdf as this vertex sampled it)
fn nee(xo: vec3f, ng: vec3f, ns: vec3f, wo: vec3f, ls: LightSample, pdfL: f32) -> vec3f {
  if (pdfL <= 0.0) { return vec3f(0.0); }
  let f = bsdf(ns, wo, ls.wi);
  if (dot(f, f) <= 0.0 || dot(ng, ls.wi) <= 0.0) { return vec3f(0.0); }
${Wl('  { let dn = dot(ls.wi, U.wall.xyz); if (dn < -1e-6) { let t = (U.wall.w - dot(xo, U.wall.xyz)) / dn; if (t > 0.0 && t < ls.dist) { return vec3f(0.0); } } }   // a lamp behind the wall\n')}  let sh = trace(xo, ls.wi, ls.dist - 4e-4);
  if (sh.tri != 0xffffffffu) { return vec3f(0.0); }
  let pb = bsdf_pdf(ns, wo, ls.wi);
  let w = pdfL * pdfL / max(pdfL * pdfL + pb * pb, 1e-12);
  return f * ls.L * w / pdfL;
}

// --- the backdrop for primary misses --------------------------------------------------------------------------
fn backdrop(px: vec2f) -> vec3f {
  let x = px.x / f32(U.size.x); let y = px.y / f32(U.size.y);
  return U.bgR.rgb + U.bgL.rgb * pow(1.0 - x, U.bgR.w) * (0.85 + 0.15 * y);
}

@compute @workgroup_size(8, 8) fn pt(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= U.size.x || gid.y >= U.size.y) { return; }
  let pix = gid.y * U.size.x + gid.x;
  let prev = ACC[pix];
  rng = pcg(pix * 9781u + u32(prev.w) * 6271u + U.size.z * 26699u + 1u);
  ldK = u32(prev.w); ldSeed = pcg(pix * 2654435761u + U.size.z * 40503u + 7u);
  // a camera ray through a jittered point of this pixel
  let px = vec2f(f32(gid.x) + ld(0u, ${A[0]}), f32(gid.y) + ld(1u, ${A[1]}));
  let ndc = vec2f(px.x / f32(U.size.x) * 2.0 - 1.0, 1.0 - px.y / f32(U.size.y) * 2.0);
  var o = U.camO.xyz;
  var d = normalize(U.camF.xyz + U.camR.xyz * ndc.x + U.camU.xyz * ndc.y);
  var thr = vec3f(1.0); var L = vec3f(0.0);
  var lastPdf = 0.0;
  let maxDepth = U.size.w;
  for (var depth = 0u; depth < 8u; depth++) {
    if (depth >= maxDepth) { break; }
    let hit = trace(o, d, 1e30);
${Wl(`    // the wall: a plane the object does not carry with it, met only from its front
    var tw = 1e30;
    { let dn = dot(d, U.wall.xyz); if (dn < -1e-6) { let t = (U.wall.w - dot(o, U.wall.xyz)) / dn; if (t > 1e-4) { tw = t; } } }
`)}    let tNear = ${wall ? 'min(hit.t, tw)' : 'hit.t'};
${Wl(`    // the cut-out (U.bgL.w = 1): the picture is the object's own coverage, white on black, anti-aliased by the same
    // jittered samples: the matte a compositor needs to lift the object off its wall. U.bgL.w = 2: only the parts
    // that wear the gloss layer's bodies (material 2 and up), so a compositor can tell the painted part from the rest
    if (U.bgL.w > 0.5) {
      var seen = hit.tri != 0xffffffffu && hit.t <= tw;
      if (seen && U.bgL.w > 1.5) { seen = TRIS[hit.tri].w >= 2u; }
      L = vec3f(select(0.0, 1.0, seen)); break;
    }
`)}
    // a light seen by a lacquer bounce, weighted against having sampled it directly; the camera itself never sees the
    // lights (they stand outside the shot, as a studio's do), so primary rays pass through them
    if (depth > 0u) {
      let lh = lights_hit(o, d, tNear);
      if (lh.t < tNear) {
        let pl = lh.pdfA / f32(NLIGHTS);
        let w = lastPdf * lastPdf / max(lastPdf * lastPdf + pl * pl, 1e-12);
        L += thr * lh.L * w;
        break;
      }
    }
    if (hit.tri == 0xffffffffu${wall ? ' && tw >= 1e30' : ''}) {
      if (depth == 0u) { L = backdrop(px); }
      break;
    }
${wall ? `    var ng: vec3f; var ns: vec3f; var x: vec3f;
    if (tw < hit.t) { ng = U.wall.xyz; ns = ng; x = o + d * tw; curMat = ${gloss + 1}u; }   // the wall wears the palette's last body
    else {
      let tr = TRIS[hit.tri];
      curMat = tr.w;
      let p0 = vpos(tr.x); let p1 = vpos(tr.y); let p2 = vpos(tr.z);
      ng = normalize(cross(p1 - p0, p2 - p0));
      ns = normalize(vnrm(tr.x) * (1.0 - hit.u - hit.v) + vnrm(tr.y) * hit.u + vnrm(tr.z) * hit.v);
      x = o + d * hit.t;
    }
` : `    let tr = TRIS[hit.tri];
${metal || gloss ? '    curMat = tr.w;\n' : ''}    let p0 = vpos(tr.x); let p1 = vpos(tr.y); let p2 = vpos(tr.z);
    var ng = normalize(cross(p1 - p0, p2 - p0));
    var ns = normalize(vnrm(tr.x) * (1.0 - hit.u - hit.v) + vnrm(tr.y) * hit.u + vnrm(tr.z) * hit.v);
    let x = o + d * hit.t;
`}    let wo = -d;
    if (dot(ng, wo) < 0.0) { ng = -ng; }
    if (dot(ns, wo) < 0.01) { ns = normalize(ns + wo * (0.01 - dot(ns, wo))); }   // a smoothed normal turned past the silhouette
    let xo = x + ng * 2e-4;
    // direct light: one light, one point on it (at the first bounce both from the R8 point, so over a pixel's samples
    // the lights and their surfaces are covered evenly), its shadow ray. (Light splitting, every light at the first
    // bounce, was measured 2026-12-13: twice the cost and more noise per sample here, so it is not used.)
    {
      let li = min(u32(dim(depth, 2u, ${A[2]}) * f32(NLIGHTS)), NLIGHTS - 1u);
      let xi = vec2f(dim(depth, 3u, ${A[3]}), dim(depth, 4u, ${A[4]}));
      var ls: LightSample; ls.pdf = 0.0;
${sample}      L += thr * nee(xo, ng, ns, wo, ls, ls.pdf);
    }
    // the next bounce, sampled from the lacquer
    let wi = sample_bsdf(ns, wo, dim(depth, 5u, ${A[5]}), vec2f(dim(depth, 6u, ${A[6]}), dim(depth, 7u, ${A[7]})));
    let pdf = bsdf_pdf(ns, wo, wi);
    if (pdf <= 1e-8 || dot(ng, wi) <= 0.0) { break; }
    thr *= bsdf(ns, wo, wi) / pdf;
    lastPdf = pdf;
    if (depth >= 2u) { let q = clamp(max(thr.r, max(thr.g, thr.b)), 0.05, 1.0); if (rnd() > q) { break; } thr /= q; }
    o = xo; d = wi;
  }
  let lum = dot(L, vec3f(0.2126, 0.7152, 0.0722));
  if (lum > U.coat.w) { L *= U.coat.w / lum; }          // a firefly ceiling per sample (keeps the mean, loses rare spikes)
  let bad = L != L; if (bad.x || bad.y || bad.z) { L = vec3f(0.0); }
  ACC[pix] = prev + vec4f(L, 1.0);
}
`;
}

// the resolve: the running mean into an HDR texture the finishing passes read
export const RESOLVE_WGSL = /* wgsl */ `
struct RS { size: vec4u };
@group(0) @binding(0) var<uniform> S: RS;
@group(0) @binding(1) var<storage, read> ACC: array<vec4f>;
@group(0) @binding(2) var OUT: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= S.size.x || gid.y >= S.size.y) { return; }
  let a = ACC[gid.y * S.size.x + gid.x];
  textureStore(OUT, vec2i(gid.xy), vec4f(a.rgb / max(a.w, 1.0), 1.0));
}`;
