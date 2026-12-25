// The object's pose: a column-major 4 × 4 from Euler angles (degrees; applied yaw, then pitch, then roll) and a
// translation. Shared by the piece (sketch.js) and the framing tools (measure/framing.mjs).
export function poseMatrix([yaw, pitch, roll], [tx, ty, tz] = [0, 0, 0]) {
  const r = Math.PI / 180, cy = Math.cos(yaw * r), sy = Math.sin(yaw * r), cp = Math.cos(pitch * r), sp = Math.sin(pitch * r), cr = Math.cos(roll * r), sr = Math.sin(roll * r);
  const Ry = [cy, 0, -sy, 0, 1, 0, sy, 0, cy], Rx = [1, 0, 0, 0, cp, sp, 0, -sp, cp], Rz = [cr, sr, 0, -sr, cr, 0, 0, 0, 1];
  const mul = (a, b) => { const o = new Array(9).fill(0); for (let c = 0; c < 3; c++) for (let rr = 0; rr < 3; rr++) for (let k = 0; k < 3; k++) o[c * 3 + rr] += a[k * 3 + rr] * b[c * 3 + k]; return o; };
  const R = mul(Rz, mul(Rx, Ry));
  return new Float32Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, tx, ty, tz, 1]);
}

// a point of the object through the pose and a pinhole camera (eye, target, fov, aspect) into NDC (x, y in −1…1 on
// screen, + right and up), or null behind the camera
export function project(p, M, { eye, target, fov }, aspect) {
  const w = [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
  const f0 = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]], fl = Math.hypot(...f0), f = f0.map((x) => x / fl);
  const r0 = [-f[2], 0, f[0]], rl = Math.hypot(...r0), r = r0.map((x) => x / rl);   // forward × up(0, 1, 0)
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [w[0] - eye[0], w[1] - eye[1], w[2] - eye[2]];
  const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  if (z <= 1e-6) return null;
  const ty = Math.tan(fov * Math.PI / 360);
  return [(d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / (z * ty * aspect), (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (z * ty)];
}
