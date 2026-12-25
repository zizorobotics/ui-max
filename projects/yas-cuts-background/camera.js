// The camera of Hero 2: a pinhole with a roll. Hero 1 turned the object and kept the camera level; here the bar keeps
// Hero 1's place among the lights and the camera rolls instead, so the bar can lie at 20° on the screen while its faces
// still see the lights the way the Y's arm does (rolling about the view axis changes no angle between a face, the
// camera and a light). One basis for the piece (sketch.js) and the framing tools (measure/), so they agree.
//
//   cameraBasis({ eye, target, roll }) → forward, right, up (unit, world); roll in degrees, + turns the picture
//                                        counter-clockwise on screen
//   project(p, cam, aspect)            → a world point to NDC (x right, y up, −1…1), or null behind the camera

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

export function cameraBasis({ eye, target, roll = 0 }) {
  const f = nrm(sub(target, eye));
  const r0 = nrm(cross(f, [0, 1, 0])), u0 = cross(r0, f);
  // the picture turns counter-clockwise by `roll` when the camera's right and up turn clockwise by it (a point on the
  // old right axis lands at (cos, sin) on screen)
  const c = Math.cos(roll * Math.PI / 180), s = Math.sin(roll * Math.PI / 180);
  const right = r0.map((x, i) => x * c - u0[i] * s), up = u0.map((x, i) => x * c + r0[i] * s);
  return { forward: f, right, up };
}

export function project(p, cam, aspect) {
  const { forward, right, up } = cameraBasis(cam);
  const d = sub(p, cam.eye), z = dot(d, forward);
  if (z <= 1e-6) return null;
  const ty = Math.tan(cam.fov * Math.PI / 360);
  return [dot(d, right) / (z * ty * aspect), dot(d, up) / (z * ty)];
}

// a point of the object through a column-major 4 × 4 pose into the world
export function toWorld(M, p) {
  return [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
}
