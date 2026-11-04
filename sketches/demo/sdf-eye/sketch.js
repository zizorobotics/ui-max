// Engine demo, not a recreation: a glowing red eye as a signed distance field. The eyeball and its
// cornea are smooth-blended spheres; the iris is a dish carved into the cornea and the pupil a pit in
// the dish; the lids are an almond-shaped hollow subtracted from a skin blob, and the hollow's height
// follows a blink curve on the loop phase (fast close, slow open, twice per loop). One key light,
// ambient with occlusion, emissive at the iris rim, then bloom, lens and grain from the finishing kit.

import { definePiece, runPiece } from '../../../lib/engine/sketch.js';
import { post } from '../../../lib/engine/index.js';
import { sdfPass } from '../../../lib/engine/sdf.js';

// ids: 1 sclera (and cornea), 2 iris, 3 pupil, 4 skin
const SCENE = /* wgsl */ `
// the eyeball turns with the gaze (U.look = yaw, pitch in radians); lids and skin stay put
fn eye_local(p: vec3f) -> vec3f { return rot_x(rot_y(p, -U.look.x), U.look.y); }
fn map(p: vec3f) -> vec2f {
  let q = eye_local(p);
  // eyeball with a wide cornea bulge at the front (+z faces the camera)
  let ball = sd_sphere(q, 1.0);
  let cornea = sd_sphere(q - vec3f(0.0, 0.0, 0.42), 0.75);
  var eye = vec2f(op_smooth_union(ball, cornea, 0.15), 1.0);
  // the iris is a shallow dish carved into the cornea, the pupil a pit in the dish
  let dish = sd_cylinder(vec3f(q.x, q.z - 1.12, q.y), 0.10, 0.42);
  eye = op_smooth_s2(vec2f(dish, 2.0), eye, 0.03);
  let pit = sd_sphere(q - vec3f(0.0, 0.0, 1.02 + 0.3 * U.pupil), U.pupil);
  eye = op_smooth_s2(vec2f(pit, 3.0), eye, 0.01);
  // skin: a blob around the eye with an almond opening whose height is the blink
  var skin = sd_ellipsoid(p - vec3f(0.0, 0.0, -0.05), vec3f(1.7, 1.3, 1.3));
  skin = op_displace_fbm(skin, p, 0.004, 6.0, 2);     // pores; displacement needs stepScale < 1 on the pass
  let opening = sd_ellipsoid(p - vec3f(0.0, 0.0, 1.0), vec3f(0.8, 0.46 * U.aperture + 0.012, 0.6));
  let lids = vec2f(op_smooth_subtract(opening, skin, 0.06), 4.0);
  return op_u2(eye, lids);
}`;

const MATERIAL = /* wgsl */ `
fn material(id: f32, p: vec3f, n: vec3f) -> Material {
  var m: Material; m.emissive = vec3f(0.0); m.metallic = 0.0; m.roughness = 0.4;
  let q = eye_local(p);
  let r = length(q.xy);
  if (id < 1.5) {                        // sclera: wet, off-white, veins thickening toward the edge
    let veins = smoothstep(0.45, 0.8, fbm3(q * 7.0 + 3.0, 3) * 0.5 + 0.5) * smoothstep(0.35, 0.95, r);
    m.albedo = mix(vec3f(0.80, 0.76, 0.72), vec3f(0.5, 0.06, 0.04), veins * 0.6);
    m.roughness = 0.12;
    // the limbus glows: the ring where the iris dish meets the cornea
    let ring = smoothstep(0.50, 0.45, r) * smoothstep(0.38, 0.43, r);
    m.emissive = vec3f(1.0, 0.07, 0.02) * ring * U.glow * 1.3;
  } else if (id < 2.5) {                 // iris: radial fibres, dark toward the pupil, glowing at the rim
    let a = atan2(q.y, q.x);
    let fibres = 0.5 + 0.5 * snoise3(vec3f(cos(a) * 5.0, sin(a) * 5.0, r * 22.0));
    m.albedo = mix(vec3f(0.05, 0.008, 0.006), vec3f(0.30, 0.03, 0.02), fibres);
    m.roughness = 0.5;
    let rim = smoothstep(0.22, 0.44, r);
    m.emissive = vec3f(1.0, 0.12, 0.03) * U.glow * rim * rim * (0.3 + 0.9 * fibres) * 0.9;
  } else if (id < 3.5) {                 // pupil: a black pit (metallic with a black albedo: no diffuse, no 4% dielectric specular)
    m.albedo = vec3f(0.002); m.metallic = 1.0; m.roughness = 0.9;
  } else {                               // skin
    m.albedo = vec3f(0.17, 0.085, 0.065) * (0.85 + 0.3 * fbm3(p * 10.0, 3)); m.roughness = 0.65;
  }
  return m;
}`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// one blink as a function of loop phase: shut over `close` of the loop, open again over `open`
const blinkPulse = (u, close = 0.025, open = 0.075) => (u < 0 || u > close + open ? 0 : u < close ? smooth(0, close, u) : 1 - smooth(close, close + open, u));

const piece = definePiece({
  name: 'sdf-eye',
  width: 1280, height: 720, fps: 30, loop: 240, seed: 7,
  seekable: true,                      // every frame is a function of its index: no histories, no particles
  quality: {
    scale: { master: 1, web: 1, mobile: 0.5 },
    steps: { master: 160, web: 96, mobile: 64 },
  },
  params: {
    blink: { value: -1, min: -1, max: 1, step: 0.01 },     // -1: follow the blink curve; 0..1: how shut the lids are
    glow: { value: 1, min: 0, max: 4, step: 0.05 },
    pupil: { value: 0.2, min: 0.06, max: 0.38, step: 0.01 },
    look: [0, 0],                                          // yaw, pitch (radians): where the eye looks
  },

  setup(ctx) {
    // the runner uploads the camera before frame() runs, so place it here too or frame 0 sees the default camera
    ctx.camera.fov = 32;
    ctx.camera.lookAt([0, 0, 3.6], [0, 0, 0.3]);
    return {};
  },

  frame(graph, ctx, t) {
    // a slight sway of the camera, periodic in the loop so captures repeat exactly
    const a = t.phase * Math.PI * 2;
    ctx.camera.lookAt([0.12 * Math.sin(a), 0.05 * Math.sin(2 * a), 3.6], [0, 0, 0.3]);
    const shut = Math.min(1, blinkPulse(t.phase - 0.30) + blinkPulse(t.phase - 0.72));
    const aperture = t.params.blink >= 0 ? 1 - t.params.blink : 1 - shut;

    const hdr = graph.texture('hdr');
    const depth = graph.depthTexture('z');     // written in reversed-Z: meshes or particles can test against it
    sdfPass(graph, {
      name: 'eye', out: hdr, depth, scene: SCENE, material: MATERIAL,
      lights: [{ pos: [2.2, 2.6, 3.2], color: [1.0, 0.92, 0.84], intensity: 34, radius: 0.5 }],
      ambient: [0.012, 0.012, 0.02],
      params: { aperture, glow: t.params.glow, pupil: t.params.pupil, look: t.params.look },
      steps: ctx.q.steps, maxDist: 12, epsilon: 4e-4, ao: true, aoDistance: 0.25, shadows: 'soft', shadowBias: 0.02, stepScale: 0.8, background: [0, 0, 0],
    });
    let cur = post.bloom(graph, hdr, { threshold: 1.0, knee: 0.5, strength: 0.35 });
    cur = post.lens(graph, cur, { chroma: 0.0035, vignette: 0.9 });
    cur = post.silver(graph, cur, { amount: 0.1, size: 1.5, crystals: 8 });
    post.display(graph, cur, { tonemap: 'agx', exposure: 1.1 });
  },
});

export default piece;
runPiece(piece);
