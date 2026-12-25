// Hero 2's timeline: every number that changes over the 20-second loop, as a function of time in seconds. The loop
// closes: the state at 20 s is the state at 0 s (the empty brown room, the camera at home).
//
//   0–0.4 s      the room
//   0.4–4.8 s    the bar pushes out of the right edge (bar.js buildSpike: one rigid piece, a one-pixel point that
//                thickens into the full bar behind it): the point crosses to the top-left corner in about a second
//                and a half, decelerating, then the wedge behind it slides on until the full bar fills the frame. It
//                is never scaled, only moved: the user's "growing and penetrating", not "stretching"
//   0.6–8 s      the camera pushes in (1.2×) with a little roll; the bar recedes in depth (its near end at the right
//                edge, about 2.5 away; its far end at the top-left corner, 4.4), so the push opens the near end faster
//                than the far: the parallax. The bar also turns a few degrees among the lights, so its highlights glide
//   8–15.4 s     a slow drift
//   15.4–19 s    it slides back into the right edge, accelerating, while the camera goes home (by 19.4 s)
// (The first cut, 2026-12-14, thickened the whole bar in place from a hairline: "it feels like someone is stretching
// it out". Its thickness curve was THICK / thickAt, kept below for the record.)

export const LOOP = 20;

// the camera's home for each layout, solved by measure/frame.mjs: the eye where Hero 1's eye is at its frame 0 (a
// reflection depends only on where the eye is, so the bar's faces show what the Y's arm showed), the camera turned
// (yaw, pitch) and rolled to lay the bar at 20° through the layout's two screen points
//   C  the top-left corner → the right edge 65 % down     (frame.mjs --layout C)
//   B  the top edge 54 % across → the right edge 30 % down (frame.mjs --layout B --x 1480)
export const HOMES = {
  C: { eye: [-0.37, 0, 2.6], yaw: -16.35, pitch: -3.40, roll: 30.09 },
  B: { eye: [-0.37, 0, 2.6], yaw: -39.43, pitch: -0.57, roll: 25.74 },
};
export const PUSH = 2.6;     // a dolly of k moves the eye forward PUSH · (1 − 1/k) (Hero 1's: its aim was 2.6 away)

const viewDir = (yaw, pitch) => {
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
  return [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
};

export const START = {
  fov: 48,
  turn: [24, -32, 10],       // Hero 1's pose: the bar stands where the Y's arm stood among the lights
  shift: [0, -0.3, 0],
  exposure: 1,
};

// the push-out: the tip's place along the bar (bar.js x: from the arm's lower end towards the top-left). In: an
// ease-out from the slot (SPIKE.base) to rest; out: the same path back, easing in. At rest the tip is past the frame's
// top-left corner (x ≈ 4.6 at home) by the wedge's length and a margin, so the frame holds only the full bar.
export const TIP = {
  from: -3,                  // the slot (SPIKE.base): nothing out
  rest: 7.9,                 // 4.6 + the wedge (3) + 0.3
  in: [0.4, 4.8], out: [15.4, 19.0],
  power: 2.2,
};

export function tipAt(sec, T = TIP) {
  const t = ((sec % LOOP) + LOOP) % LOOP;
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const a = clamp((t - T.in[0]) / (T.in[1] - T.in[0])), b = clamp((t - T.out[0]) / (T.out[1] - T.out[0]));
  const k = (1 - Math.pow(1 - a, T.power)) * (1 - Math.pow(b, T.power));
  return T.from + (T.rest - T.from) * k;
}

export const THICK = {
  hair: 0.003,               // one pixel at the bar's middle (a pixel there is about 0.0027 across)
  full: 0.3,                 // the Y's bar
  grow: [0.6, 4.6],
  thin: [15.8, 18.8],
};

// keys: [time, dolly (× closer), roll (° added), yaw sway (°), pitch sway (°)]; `hold` keys have zero velocity
export const MOTION = {
  keys: [
    [0, 1, 0, 0, 0], [0.6, 1, 0, 0, 0], [8, 1.2, -2.5, 2, -1.5], [13, 1.17, -3.5, 4, -0.5], [16.5, 1.1, -1.5, 2, 0.5],
    [19.4, 1, 0, 0, 0], [20, 1, 0, 0, 0],
  ],
  hold: [0, 0.6, 19.4, 20],
};

// Hermite through the keys, tangents from the neighbours (Catmull–Rom on uneven times), zero at the holds
function track(sec, keys, col, hold) {
  const t = ((sec % LOOP) + LOOP) % LOOP;
  let k = 0;
  while (k < keys.length - 2 && t > keys[k + 1][0]) k++;
  const tan = (i) => {
    if (hold.includes(keys[i][0]) || i === 0 || i === keys.length - 1) return 0;
    return (keys[i + 1][col] - keys[i - 1][col]) / (keys[i + 1][0] - keys[i - 1][0]);
  };
  const [t0, t1] = [keys[k][0], keys[k + 1][0]], h = t1 - t0, u = Math.min(1, Math.max(0, (t - t0) / h));
  const p0 = keys[k][col], p1 = keys[k + 1][col], m0 = tan(k) * h, m1 = tan(k + 1) * h;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
}

// smootherstep (zero velocity and acceleration at both ends)
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (t * 6 - 15) + 10); };

// the bar's thickness: on a log scale between the hairline and the full bar
export function thickAt(sec, T = THICK) {
  const t = ((sec % LOOP) + LOOP) % LOOP;
  const k = ease(...T.grow, t) * (1 - ease(...T.thin, t));
  return T.hair * Math.pow(T.full / T.hair, k);
}

export function stateAt(sec, layout = 'C') {
  const H = HOMES[layout], K = MOTION.keys, Hd = MOTION.hold;
  const dolly = track(sec, K, 1, Hd), roll = track(sec, K, 2, Hd), yaw = track(sec, K, 3, Hd), pitch = track(sec, K, 4, Hd);
  const f = viewDir(H.yaw, H.pitch);
  const eye = H.eye.map((v, i) => v + f[i] * PUSH * (1 - 1 / dolly));
  const target = eye.map((v, i) => v + f[i]);
  return {
    fov: START.fov, eye, target, roll: H.roll + roll, turn: [START.turn[0] + yaw, START.turn[1] + pitch, START.turn[2]],
    shift: START.shift, exposure: START.exposure, w: thickAt(sec), tip: tipAt(sec), dolly,
  };
}
