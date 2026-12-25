// Hero 3's timeline (YAS Marketplace): the phone floats at an angle, big in the right half of the frame and running off
// its bottom, and sways: it turns about 35° on its long axis and back over the 20-second loop, so the studio's lights
// glide across its back glass, its camera and its metal frame, while the camera pushes in a little and comes back.
// Everything is a cosine of the loop's phase, so the seam is smooth (the user's picks, 2026-12-14: slow sway, screen
// off, big right cropped, deep teal).

export const LOOP = 20;

// the camera: Hero 1's eye (a reflection depends only on where the eye is), turned (yaw, pitch in degrees) and rolled so
// the phone sits in the frame's right half; a dolly of k moves the eye forward PUSH · (1 − 1/k)
export const CAMERA = { eye: [-0.37, 0, 2.6], yaw: -7.5, pitch: -2, roll: 0, fov: 48 };
export const PUSH = 2.6;

// the phone's pose (yaw about its long axis, pitch, roll in its plane; degrees) and place, at the loop's start; the
// sway adds to the yaw; a slow pitch drift keeps it alive
// the tilt (pitch +22°: the top leans away) turns the back glass towards Hero 1's big panel below the object, so the
// glass carries a teal reflection that the sway slides across it (measure/tilt1.png: at pitch −8 the back reflected
// only the dark behind the camera and stayed black)
export const POSE = { turn: [-22, 22, -16], shift: [0.0, -0.72, -0.4] };
export const SWAY = { yaw: 35, pitch: 3, dolly: 0.1 };

const viewDir = (yaw, pitch) => {
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
  return [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
};

export function stateAt(sec, over = {}) {
  const C = { ...CAMERA, ...(over.camera || {}) }, Po = { ...POSE, ...(over.pose || {}) }, S = { ...SWAY, ...(over.sway || {}) };
  const ph = 2 * Math.PI * (((sec % LOOP) + LOOP) % LOOP) / LOOP;
  const k = 0.5 - 0.5 * Math.cos(ph);                 // 0 → 1 (at 10 s) → 0, eased at both ends
  const dolly = 1 + S.dolly * k;
  const f = viewDir(C.yaw, C.pitch);
  const eye = C.eye.map((v, i) => v + f[i] * PUSH * (1 - 1 / dolly));
  const target = eye.map((v, i) => v + f[i]);
  return {
    fov: C.fov, eye, target, roll: C.roll,
    turn: [Po.turn[0] + S.yaw * k, Po.turn[1] + S.pitch * Math.sin(ph), Po.turn[2]], shift: Po.shift,
    exposure: 1, dolly,
  };
}
