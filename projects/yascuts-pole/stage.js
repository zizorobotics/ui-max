// The pole's stage, for the path tracer: where the camera, the wall and the lamps are, what the enamels are, and what
// the pole and the camera do at each moment. World space: the pole stands on the origin, its axis up; the camera is on
// +z looking at it; the wall is behind at z = WALL.z.
//
// The picture is of the POLE, not of a page: a tall frame with the pole in its middle, the camera straight in front.
// A page is as wide as its screen, so a picture of the whole page would fit one shape of screen only; this one is
// laid on any page, at any place, by the page itself (site/). It was first a film; it is now the pole's LIGHT, baked
// (bake.mjs), with the paint put under it live by the page (LIVE below says what the page must know for that). The
// frames this stage still describes moment by moment (stateAt) are the path tracer's own whole renders of the intro:
// the reference the live page is held against. What moves is what belongs to the pole:
//   the turn    the pole really rotates about its axis: its own spin, plus, while it crosses the page, the turn of a
//               roller covering that distance (on the page the drum turns and the caps stand, as a real pole's do)
//   the zoom    the user's "3×" opening is the camera's zoom: a close-up at full sharpness (its own bake), and the
//               snap is the zoom letting go. (Scaling a finished picture up three times would only blur it.)
// The timing and the turn are the page's own (site/timeline.js INTRO, turnAt), so the two cannot drift apart.
//
//   the camera   a long lens (30°) from 4.35 back: the frame is 2.33 tall at the pole, and the caps show their
//                roundness (the collar above the eye shows its underside, the one below its top)
//   the wall     a matte plane behind: it takes the pole's shadow, and the pole's edges mirror it
//   the lamps    softboxes far away (LIGHTS), so the light is the same on every part of the pole

import { INTRO, outExpo, turnAt, ROLL } from './site/timeline.js';
import { pigmentFor } from './gloss.wgsl.js';
import { POLE, CAP, periodOf, stitchOf } from './model.js';

const DEG = Math.PI / 180;
export const lin = (h) => [1, 3, 5].map((k) => { const v = parseInt(h.slice(k, k + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });

export const FPS = 60;
export const FILM = { w: 1296, h: 2160 };                           // the frame: 0.6 wide for 1 high
export const CAMERA = { eye: [0, 0, 4.35], target: [0, 0, 0], fov: 30 };
export const HALF_H = CAMERA.eye[2] * Math.tan(CAMERA.fov * DEG / 2), HALF_W = HALF_H * FILM.w / FILM.h;   // the frame at the pole
export const WALL = { z: -0.5, n: [0, 0, 1] };     // close behind the pole: its shadow stays near it

// The enamels (the gloss layer's bodies), given as how each should LOOK under the coat; the pigment that looks so is
// worked out (a pigment is lighter than its varnished look). The last body is the wall's: bare, no coat.
export const BODIES = [
  { name: 'black', look: '#15110e', coat: 1 },
  { name: 'gold', look: '#e2a93a', coat: 1 },
  { name: 'ivory', look: '#f1e4c6', coat: 1 },
  { name: 'wall', look: '#1d1915', coat: 0 },
];
export const palette = (bodies = BODIES) => new Float32Array(bodies.flatMap((b) => [...(b.coat ? pigmentFor(lin(b.look)) : lin(b.look)), b.coat]));
// the pole wearing ONE enamel all over (k: which of BODIES); the wall as it is. What the light passes are rendered
// with (bake.mjs): the light on a turning pole never changes, only which enamel is under it.
export const ENAMELS = BODIES.filter((b) => b.coat).map((b) => b.name);
export const flatPalette = (k) => palette(BODIES.map((b) => (b.coat ? BODIES[k] : b)));
export const COAT = { rough: 0.03, f0: 0.04 };                       // the clear coat: near mirror
export const METAL = { f0: [1.0, 0.77, 0.34], rough: 0.24 };          // the caps: gold, a satin polish

const WHITE = [1, 0.97, 0.92];
// A lamp by where it stands: its azimuth (degrees from the camera's side of the room, + to the right), its elevation,
// and its size AS THE POLE SEES IT (degrees wide and high). Every lamp stands FAR (40 units, twenty pole lengths): the
// light is then the same all over the pole, and its shadows fall the same way from every part of it.
const FAR = 40;
const lamp = (name, az, el, [w, h], intensity, soft, ramp = [1, 1], color = WHITE) => {
  const ce = Math.cos(el * DEG);
  return { name, centre: [FAR * Math.sin(az * DEG) * ce, FAR * Math.sin(el * DEG), FAR * Math.cos(az * DEG) * ce], aim: [0, 0, 0],
    size: [2 * FAR * Math.tan(w * DEG / 2), 2 * FAR * Math.tan(h * DEG / 2)], color, intensity, soft, ramp };
};
// The set was first five strips at eye level: five hard vertical lines down the drum. The user (2026-12-20): "the
// lighting is awful", and the stripes read as sliding up, not as a pole turning. The lamps had a hand in that: where
// a stripe's edge crosses the hard edge of a highlight there is a corner, and that corner can only run straight up
// the highlight's edge. Ten such edges were ten rails for the stripes to climb. So the rule of this set: NO HARD
// UPRIGHT EDGE ON THE FACE OF THE DRUM. It is a round thing lit from one side: one highlight that swells and fades
// with no edge at all, a lit side and a shadow side so the stripes pass from light into shade as they go round, a
// faint wide sheen so the black is round too, and the one hard line kept where the eye wants it, on the outline.
export const LIGHTS = [
  // the top light: a big box above, in front and to the left. It lights the bodies and the wall and throws the pole's
  // soft shadow down the wall. An upright drum mirrors only what is level with the eye, so the drum's coat never
  // shows it; the domes of the caps do, and it is their highlight
  lamp('top', -35, 52, [46, 30], 3.2, 0.3),
  // the ceiling and the floor: wide, dim cards. Polished metal has no colour of its own, only what it mirrors: with
  // nothing above and below, a gold dome is a black mirror with two streaks. These are what make the caps gold.
  lamp('ceiling', 0, 78, [80, 60], 0.9, 0.4),
  lamp('floor', 0, -68, [80, 60], 0.55, 0.4),
  // the key: a big box at the left front, a little above the eye, whose light swells from nothing at its sides to full
  // in its middle (soft 1: no edge anywhere), a little stronger on its outer side. Its picture in the coat is THE
  // highlight: a broad glow with a near-white core that melts away to both sides, and, the box standing above the
  // eye, fades down the drum to half: light that falls from above, not a rail. (Narrower and hotter, 34° at 30, it
  // was still a line the stripes climbed: measure/twist.py.)
  lamp('key', -56, 12, [50, 80], 22, 1, [0.45, 1]),
  // the sheen: a wide, very soft, dim card in front, a little to the right. In the black lacquer it is a faint
  // gradient across the shadow side: enough for the eye to read the black as round
  lamp('sheen', 18, 0, [70, 50], 0.5, 1),
  // the rim: a strip standing close behind the pole's shadow side, just in front of the wall (the film is of the
  // pole in one place, so a near lamp is no trouble here). Only grazing rays find it, at the very edge, where a coat
  // reflects most: a fine light line that lifts the dark side of a black thing off a dark wall. It sits ON the
  // outline, not on the face, so it is no rail for the stripes.
  { name: 'rim', centre: [0.42, 0, -0.42], aim: [0, 0, 0], size: [0.16, 2.6], color: WHITE, intensity: 2.5, soft: 0.6, ramp: [1, 1] },
];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const REACH = CAP.reach * POLE.R;                             // the pole's widest radius (the collar's beads)
export const HEIGHT = POLE.L + 2 * CAP.above * POLE.R;               // from button to button
export { ROLL };   // the turn of a roller crossing the page (site/timeline.js: the page turns the pole by it too)

// a moment of the intro: the pole's turn (yaw, degrees: the page's own turnAt) and the camera's zoom
export function stateAt(sec, K = INTRO) {
  const t1 = K.hold, t2 = t1 + K.snap, t3 = t2 + K.travel;
  const zoom = K.scale + (1 - K.scale) * outExpo(clamp01((sec - t1) / K.snap));
  return { yaw: turnAt(sec, K) / DEG, zoom,
    phase: sec < t1 ? 'hold' : sec < t2 ? 'snap' : sec < t3 ? 'travel' : sec < t3 + K.settle ? 'settle' : 'idle' };
}
export const INTRO_END = INTRO.hold + INTRO.snap + INTRO.travel + INTRO.settle;
// once at rest the picture repeats every time the helix has turned one band on: the idle loop
export const LOOP_SEC = 2 * Math.PI / POLE.bands.starts / INTRO.spinIdle;
export const FRAMES = { intro: Math.round(INTRO_END * FPS), loop: Math.round(LOOP_SEC * FPS) };

// What a page needs to know to put the PAINT on the pole itself, live, under the light the path tracer rendered
// (bake.mjs writes it into pole.json; site/pole.js and measure/rebuild.py read it). The pole is a round thing under
// lamps that do not move: as it turns, the light on every point of the picture stays as it is, and only the enamel
// under it changes. So where the camera's ray meets the drum, and which enamel the helix puts there at a given turn,
// is all the page has to work out, and both are the model's own arithmetic (model.js bandAt):
//   camera   the eye's distance from the axis, and the tangent of half its field (at zoom 1; a zoom divides it)
//   pole     the drum's radius and length; `starts` helices of `period` along the axis; of one period, gold from 0
//            to `gold`, the pinstripe from line[0] for line[1]; the pinstripe is `stitches` dashes to a turn, each
//            `stitch` of its pitch long, its upper edge set `lean` radians round from its lower (the square cut)
//   shares   of the drum's surface: black, gold, ivory (what a cap mirrors of the drum, on the whole)
export const LIVE = (() => {
  const B = POLE.bands, S = stitchOf(POLE), dash = S.on / S.pitch, gold = B.w1, ivory = B.w2 * dash;
  return {
    camera: { distance: CAMERA.eye[2], tan: Math.tan(CAMERA.fov * DEG / 2) },
    pole: { radius: POLE.R, length: POLE.L, starts: B.starts, period: periodOf(POLE), gold, line: [B.off2, B.w2], stitches: POLE.stitch.turn, stitch: dash, lean: S.lean },
    shares: [1 - gold - ivory, gold, ivory],
  };
})();

// what the page needs to know about the frame and the pole's place in it, as shares of the frame's height (written
// with the bake as pole.json; fps and frames: the reference frames' own timing, not the page's)
export const METRICS = {
  fps: FPS, frames: FRAMES, aspect: FILM.w / FILM.h,
  drum: POLE.R / (2 * HALF_H), reach: REACH / (2 * HALF_H), height: HEIGHT / (2 * HALF_H), drumLength: POLE.L / (2 * HALF_H),
  zoom: INTRO.scale,
};
