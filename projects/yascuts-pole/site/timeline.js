// The pole's choreography, as pure functions of time (so every frame can be tested and replayed). One timing, used by
// both sides: the page turns the pole live by it (pole.js: where the pole's frame lies on the page, the camera's zoom,
// the turn, the matte that uncovers the text), and the path tracer renders its whole reference frames by it
// (../stage.js). "film" in the names below is the pole's frame: the pole was first a film laid on the page.
//
// The user's intro (2026-12-20): the pole opens near the left edge at about three times its size, spinning; in well
// under a second it snaps to its real size, the spin unbroken; then it eases in towards the right edge with a faster
// spin, and the headline is uncovered beneath it as it passes: masked, with a hard edge, never faded.
//   0 … hold                 huge at the left, turning (the camera zoomed three times: the close-up's own bake)
//   hold … +snap             to its real size on the left dock (the zoom lets go; an exponential ease-out: quick, no
//                            bounce)
//   … +travel                travels to the right dock (the page moves the frame). It ROLLS: on top of its own spin
//                            it turns as far as a roller covering that distance would, so the faster spin has a cause
//   after                    docked; the spin settles to its slow idle, and from there the pole is the page's to turn
// Lengths are CSS pixels, x from the page's left edge.

export const clamp = (lo, v, hi) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v) => clamp(0, v, 1);

export const INTRO = {
  scale: 3,                 // opens this many times its size
  hold: 0.5, snap: 0.4, travel: 1.2,     // seconds
  startPast: 0.03,          // at the start its left side is this share of the width past the page's left edge
  // its own spin (rad/s) while it performs and at rest; seconds to settle. At rest the helix (two starts) comes round
  // to the same picture every half turn: π / 3.5 makes that exactly 3.5 s, a whole number of frames, so the rendered
  // idle loop closes on itself
  spinIntro: 2.4, spinIdle: Math.PI / 3.5, settle: 1.6,
  roll: 1,                  // 1: turns as a rolling cylinder would; 0: slides
  ease: [0.6, 0.02, 0.2, 1],             // the travel's curve (a CSS cubic-bezier): eases in, lands softly
};
export const INTRO_END = INTRO.hold + INTRO.snap + INTRO.travel + INTRO.settle;
// The reveal is a matte, not a fade (the user, 2026-12-20: "I asked you to mask it"): the page is cut by a hard
// edge that rides on the pole's axis. The pole is solid and in front, so the cut itself is never seen: the letters
// are uncovered exactly at the pole's trailing outline, as a mask in After Effects would do it.

// y of a CSS cubic-bezier(x1, y1, x2, y2) at x, and its slope dy/dx
export function bezier([x1, y1, x2, y2], x) {
  const f = (a, b, u) => 3 * a * u * (1 - u) * (1 - u) + 3 * b * u * u * (1 - u) + u * u * u;
  const df = (a, b, u) => 3 * a * (1 - u) * (1 - 3 * u) + 3 * b * u * (2 - 3 * u) + 3 * u * u;
  if (x <= 0) return { y: 0, slope: 0 };
  if (x >= 1) return { y: 1, slope: 0 };
  let lo = 0, hi = 1, u = x;
  for (let i = 0; i < 40; i++) { u = (lo + hi) / 2; if (f(x1, x2, u) < x) lo = u; else hi = u; }
  const dx = df(x1, x2, u);
  return { y: f(y1, y2, u), slope: dx > 1e-9 ? df(y1, y2, u) / dx : 0 };
}

// an exponential ease-out that lands exactly on 1 (the plain 1 − 2^(−10u) stops a thousandth short, which would show
// as a hitch where the snap hands over to the travel)
export const outExpo = (u) => (u >= 1 ? 1 : (1 - Math.pow(2, -10 * u)) / (1 - Math.pow(2, -10)));

// the pole's own spin, integrated: spinIntro until it docks, then easing (a smoothstep) to spinIdle over `settle`
export function ownTurn(t, tDock, K = INTRO) {
  const rate = (tt) => { const u = clamp01((tt - tDock) / K.settle), s = u * u * (3 - 2 * u); return K.spinIntro + (K.spinIdle - K.spinIntro) * s; };
  if (t <= tDock) return { angle: K.spinIntro * t, rate: K.spinIntro };
  const u = clamp01((t - tDock) / K.settle);
  // ∫ smoothstep = u³ − u⁴/2
  const eased = K.spinIntro * (u * K.settle) + (K.spinIdle - K.spinIntro) * (u * u * u - u * u * u * u / 2) * K.settle;
  const after = Math.max(0, t - tDock - K.settle) * K.spinIdle;
  return { angle: K.spinIntro * tDock + eased + after, rate: rate(t) };
}

// The turn of a roller crossing the page, in radians, for a 16 : 9 page (the page's own distance between its docks,
// over the pole's radius on that page: filmLayout below). A narrower page moves the pole less far for the same turn;
// over 1.2 s nobody can count the slip.
export const ROLL = 19.4;

// The pole's turn at t seconds of the intro, radians: its own spin, plus, while it crosses the page, the turn of a
// roller covering that distance. One function for the page (it turns the pole live) and for the path tracer's
// reference frames (stage.js), so the two show the same turn at the same moment.
export function turnAt(t, K = INTRO) {
  const t2 = K.hold + K.snap, t3 = t2 + K.travel;
  return ownTurn(t, t3, K).angle + K.roll * ROLL * bezier(K.ease, clamp01((t - t2) / K.travel)).y;
}
// and how fast it is turning then, radians a second (what the page's motion blur is as long as)
export function turnRate(t, K = INTRO) {
  const t2 = K.hold + K.snap, t3 = t2 + K.travel, u = (t - t2) / K.travel;
  return ownTurn(t, t3, K).rate + (u > 0 && u < 1 ? K.roll * ROLL * bezier(K.ease, u).slope / K.travel : 0);
}

// Where the film lies on a page W × H. F is what the film says of itself (assets/pole.json: the pole's sizes as shares
// of the frame's height, the frame's shape). The frame is shown as tall as the page, so the pole stands the page's
// height less its own margins. At rest it takes a column at the right: all of itself and a margin on a wide page; on
// a narrow one (a phone held upright) the column is held to a quarter of the width, and the pole stands partly past
// the page's edge, like a pillar the frame cuts.
export function filmLayout(W, H, F, K = INTRO) {
  const size = H, drum = F.drum * size, reach = F.reach * size, edge = clamp(14, 0.036 * W, 56);
  const col = Math.min(2 * reach + 2 * edge, 0.24 * W);
  return { W, H, size, drum, reach, edge, col, frameW: F.aspect * size,
    xLeft: edge + reach,                       // the travel starts with the whole pole just inside the left edge
    xRight: W - col + edge + reach,            // and ends with its left side a margin inside its column
    xOpen: -K.startPast * W + K.scale * drum,  // zoomed: the drum's left side a little past the page's left edge
  };
}

// the intro at t seconds: where the pole's axis is on the page, the film's zoom then (the page needs it only to know
// how big the pole looks), where the matte's edge is (the page shows to the left of it; Infinity: all of it), and
// whether the performance is over
export function filmPose(t, L, K = INTRO) {
  const t1 = K.hold, t2 = t1 + K.snap, t3 = t2 + K.travel;
  const a = outExpo(clamp01((t - t1) / K.snap));
  const b = bezier(K.ease, clamp01((t - t2) / K.travel));
  const x = t < t2 ? L.xOpen + (L.xLeft - L.xOpen) * a : L.xLeft + (L.xRight - L.xLeft) * b.y;
  return { x, zoom: K.scale + (1 - K.scale) * a,
    reveal: t < t2 ? 0 : t >= t3 ? Infinity : Math.max(0, x),
    phase: t < t1 ? 'hold' : t < t2 ? 'snap' : t < t3 ? 'travel' : t < t3 + K.settle ? 'settle' : 'idle',
    done: t >= t3 + K.settle };
}
