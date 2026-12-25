// The timeline: every number that changes over the 20-second loop, as a function of time in seconds.
// Keys are measured from the reference (measure/); between keys the values ease (smoothstep), and the loop closes:
// the state at 20 s is the state at 0 s.

export const LOOP = 20;

// the hard Y at frame 0: camera, the object's turn (yaw, pitch, roll in degrees) and placement, the backdrop
export const START = {
  // The reference star's pose and camera, fitted to its frame 0 (measure/fitbends.mjs: every lens gives the same
  // turn): fov 48, eye 1.42, turn [39.8, -35.2, 20.1], shift [0.101, -0.03]. The star (shape=1) uses that exactly; the
  // Y in it is a tangle (an abstract star survives any angle, a letter does not), so the Y takes the same kind of turn,
  // gentler, from a little further back, until it reads.
  fov: 48,
  // the camera pans left of the Y's origin so the Y's visible middle is the screen's middle (measure/framing.mjs: it
  // sat at −0.18 of the half-width); the camera moves, not the Y, so the Y keeps its place among the lights
  eye: [-0.37, 0, 2.6],
  target: [-0.37, 0, 0],
  // pushing in, the aim rises by this many times what keeps the top edge still at a plain dolly: the turn and sway
  // lift the arm tops too (1 let them run 0.13 past the top at 12–15 s)
  liftK: 2.7,
  turn: [24, -32, 10],
  shift: [0.0, -0.3, 0],
  // measured: #08001a at the left edge, #010003 at the right (set by measuring our frame: the tone curve keeps ~0.65 × here)
  backdrop: { left: [0.0055, 0.0, 0.023], right: [0.0002, 0.0, 0.0016], curve: 1.6 },
  exposure: 1,
};

// The camera and the turn over the loop, measured on the reference (measure/camera.py: the similarity that maps frame 0
// onto each frame): still through the crumple (0–2.5 s), a slow push in to about 1.2× with a roll of about −4.5° by
// 7–8 s, wandering at 1.1–1.2× and −5 to −7° (the low correlation there is the star also turning in depth) to 16 s, then
// back out: about 1.1× at 18 s while already hard, home by 19.5 s.
// keys: [time, dolly (× closer), roll (°), yaw sway (°), pitch sway (°)]; `hold` keys have zero velocity.
export const MOTION = {
  keys: [
    [0, 1, 0, 0, 0], [2.5, 1, 0, 0, 0], [7.5, 1.2, -4.5, 3, -2], [12, 1.14, -5, 7, -1], [15.5, 1.18, -6.5, 4, 1],
    [18, 1.1, -0.5, 1, 0], [19.6, 1, 0, 0, 0], [20, 1, 0, 0, 0],
  ],
  hold: [0, 2.5, 19.6, 20],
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

export function stateAt(sec) {
  const K = MOTION.keys, H = MOTION.hold;
  const dolly = track(sec, K, 1, H), roll = track(sec, K, 2, H), yaw = track(sec, K, 3, H), pitch = track(sec, K, 4, H);
  // pushing in, the camera's aim rises just enough to keep the Y's top where it was (the whole top stays in frame, the
  // stems run off the bottom): the half-height seen at the target, h = distance · tan(fov / 2), shrinks by 1 / dolly
  const h1 = Math.hypot(...START.eye.map((v, i) => v - START.target[i])) * Math.tan(START.fov * Math.PI / 360);
  const lift = h1 * (1 - 1 / dolly) * START.liftK;
  const target = [START.target[0], START.target[1] + lift, START.target[2]];
  const eye = START.eye.map((v, i) => target[i] + (v - START.target[i]) / dolly);
  return { ...START, eye, target, turn: [START.turn[0] + yaw, START.turn[1] + pitch, START.turn[2] + roll] };
}

// The skin (sim.js), measured off the reference frame by frame (measure/crumple-sheet.png, firm-sheet.png,
// wrinkle-zoom.png):
//   0–1.2 s     hard
//   1.2–1.5 s   the core lets go as a front, from the right point across to the left (1.2 s: wrinkles at the right
//               point only; 1.4 s: the right half; 1.5 s: everywhere)
//   1.4–1.9 s   crumpled: crosswise wrinkles about 0.4 of the bar apart at first, coarsening and deepening (1.8 s),
//               diagonal ones at the bends
//   1.9–2.3 s   pressure fills the skin: the wrinkles pull out, the tubes round and thicken
//   2.3–16.5 s  soft taut tubes, a few wrinkles left on the inside of the bends, a slow breath
//   16.5–18 s   the pressure goes, the core takes the skin back: hard bevelled bars by 18.0 s
//   18–20 s     hard (the loop's seam is a stretch of rest)
export const SKIN = {
  release: { start: 1.2, spread: 0.22, rise: 0.2, dir: [1, 0.55], jitter: 0.03 },
  substeps: 16,
  // the material (XPBD compliances, the inverse of stiffness): a skin that hardly stretches, shears a little, and
  // bends with a stiffness that, against the released core's foundation stiffness, sets the wrinkle spacing:
  // λ = 2π √h (k_bend / k_core)^¼. Round 1 (k_bend 1, k_core 600) gave wrinkles half the reference's spacing, so
  // the ratio is 16× (λ doubles): k_bend 4, k_core 150.
  // round the bar the skin bends stiffer (bendRoundC), so the extra length folds crosswise, as the reference's does,
  // instead of crinkling lengthwise; the flaws are a smooth field (flawFreq per unit length, ~0.2 apart)
  stretchC: 0, shearC: 2e-6, bendC: 0.25, bendRoundC: 0.08, imperfect: 0.006, flawFreq: 5,
  // shape memory: how much of the hard shape's curvature the skin keeps once soft; along the bar it keeps most (the
  // corners of the outline stay corners, like the star's points), round the bar less (the section goes soft, a pillow)
  memoryAlong: 0.85,
  // the core is solid (contact): the skin is drawn onto it (shrink) and can only fold outward; in the soft phase the
  // contact sits `contact` inside the hard surface, so the inflated skin may round the corners a little
  crumple: { kSoft: 150, slackA: 0.2, slackR: 0.015, shrink: 0.003, memory: 0.35, contact: 0 },
  // soft: the core still holds the outline gently, so the sharp arm corners become soft bends, not balloon loops
  // (round 3: kSoft 60 and memory 0.35 still let the 56° arm tops round into loops: the mitre's elliptical ring went round)
  soft: { kSoft: 250, slackR: 0.08, pressure: 30, memory: 0.6, breath: 0.03, breathPeriod: 6.5, contact: 0.03 },
  kAnchor: 40,
  damp: { soft: 2.5, firm: 25 },
  keys: { inflate: [1.8, 2.25], deflate: [16.3, 17.4], firm: [16.6, 18.0] },
};

const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// the skin's numbers at a time (the per-vertex release front is applied on the GPU from each vertex's release time)
export function skinAt(sec, K = SKIN) {
  const inf = ease(...K.keys.inflate, sec), def = ease(...K.keys.deflate, sec), firm = ease(...K.keys.firm, sec);
  const breath = 1 + K.soft.breath * Math.sin(2 * Math.PI * (sec - K.keys.inflate[1]) / K.soft.breathPeriod);
  return {
    kSoft: Math.exp(mix(Math.log(K.crumple.kSoft), Math.log(K.soft.kSoft), inf)),
    slackA: K.crumple.slackA * (1 - inf),
    slackR: mix(K.crumple.slackR, K.soft.slackR, inf) * (1 - def),
    pressure: K.soft.pressure * inf * (1 - def) * breath,
    memory: mix(K.crumple.memory, K.soft.memory, inf),
    memoryAlong: K.memoryAlong,
    shrink: K.crumple.shrink * (1 - inf),
    contact: mix(K.crumple.contact, K.soft.contact, inf),
    firm,
    // the core's stiffness comes back on a cubic: on a log scale of stiffness a linear return snaps the skin home in
    // the first fifth of the window (round 6: hard by 17.2 s where the reference is still soft at 17.0)
    firmCore: firm * firm * firm,
    kAnchor: K.kAnchor,
    damp: mix(K.damp.soft, K.damp.firm, firm),
    stretchC: K.stretchC, shearC: K.shearC, bendC: K.bendC, bendRoundC: K.bendRoundC, imperfect: K.imperfect, flawFreq: K.flawFreq,
  };
}
