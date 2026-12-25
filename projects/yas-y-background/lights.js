// The studio as physical lights: rectangles of light at real places around the Y, in world space (the camera on +z
// looking at the origin, +y up), each aimed at a point. A glossy black object shot this way shows each light only
// where its faces can see it from where they are, so the highlights slide and change across a face: the gradients are
// geometry, not tuning. The arrangement is a product shot's: the big sources behind, above, below and to the sides
// (rim and side light), nothing bright behind the camera, so the fronts stay black.
//
//   lightsInObject(LIGHTS, pose) → Float32Array, 20 floats per light, in the object's frame (tracer.js layout)

export const LIGHTS = [
  // name, centre, size [width, height], aimed at, colour (linear, per unit intensity), intensity, edge softness
  // (fraction of the half size), ramp [at −width/2, at +width/2] (a gradient softbox)
  // Placed by where the Y's faces look in this pose (measure/reflections.mjs y 0, world directions):
  //   the undersides of the arm tops and the V, the broadest faces in view, look down (0 … 0.36, −0.9 … −0.99, −0.14 …
  //   −0.31): the star's lavender slab is the same kind of face, a bar's underside seen from below → a big, evenly lit
  //   lavender softbox under the Y
  //   the right stem's long inner face looks (−0.78, −0.33, −0.53), the left stem's and the left arm's faces nearby
  //   (−0.55 … −0.9, −0.2 … −0.4, −0.3 … −0.73) → a tall gradient softbox out there, so they glide from dark to blue
  //   the fronts look up (0.1 … 0.75, 0.37 … 0.98): the overhead box dimmed to a graded sheen, so they stay near black
  //   the edges between the fronts and the undersides sweep through the horizon behind → the back rim strip
  { name: 'under lavender', centre: [0.3, -2.9, -0.9], size: [4.2, 2.2], aim: [0.1, 0.2, 0], color: [0.14, 0.088, 1.0], intensity: 52, soft: 0.08, ramp: [0.85, 1] },
  { name: 'left gradient', centre: [-2.4, -1.0, -1.7], size: [1.4, 3.2], aim: [0, -0.3, 0], color: [0.06, 0.045, 1.0], intensity: 40, soft: 0.15, ramp: [0.05, 1] },
  { name: 'overhead sheen', centre: [0.6, 2.8, 0.2], size: [3.0, 1.6], aim: [0, 0, 0], color: [0.1, 0.065, 1.0], intensity: 10, soft: 0.4, ramp: [0.0, 1] },
  { name: 'left strip', centre: [-2.7, 0.8, -0.6], size: [0.18, 3.4], aim: [0, 0, 0], color: [0.75, 0.75, 1.0], intensity: 30, soft: 0.1, ramp: [1, 1] },
  { name: 'right gradient', centre: [2.6, 0.0, -1.6], size: [1.4, 3.0], aim: [0, 0, 0], color: [0.1, 0.065, 1.0], intensity: 26, soft: 0.2, ramp: [0.1, 1] },
  { name: 'back rim strip', centre: [0.0, 0.5, -3.0], size: [4.4, 0.18], aim: [0, 0, 0], color: [0.6, 0.55, 1.0], intensity: 30, soft: 0.1, ramp: [0.5, 1] },
  { name: 'front fill', centre: [-1.5, -0.5, 3.5], size: [2.5, 2.5], aim: [0, 0, 0], color: [0.05, 0.04, 1.0], intensity: 0.6, soft: 0.5, ramp: [1, 1] },
];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// world → object: p_obj = Rᵀ (p − shift), v_obj = Rᵀ v (R the pose's 3 × 3, column-major in a 4 × 4)
export function toObject(M) {
  const R = (r, c) => M[c * 4 + r];
  const shift = [M[12], M[13], M[14]];
  const vec = (v) => [0, 1, 2].map((c) => R(0, c) * v[0] + R(1, c) * v[1] + R(2, c) * v[2]);
  const point = (p) => vec(sub(p, shift));
  return { vec, point };
}

export function lightsInObject(list, M) {
  const T = toObject(M);
  const out = new Float32Array(list.length * 20);
  list.forEach((L, k) => {
    const n = nrm(sub(L.aim, L.centre));                       // the light leaves along n, toward what it is aimed at
    const ref = Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    const across = nrm(cross(ref, n)), up = nrm(cross(n, across));
    const u = across.map((x) => x * L.size[0] / 2), v = up.map((x) => x * L.size[1] / 2);
    const c = T.point(L.centre), uo = T.vec(u), vo = T.vec(v), no = T.vec(n);
    out.set([...c, 0, ...uo, L.ramp[0], ...vo, L.ramp[1], ...no, 0, ...L.color.map((x) => x * L.intensity), L.soft], k * 20);
  });
  return out;
}
