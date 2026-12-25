// The modelled pole and its stage, checked without a GPU: the mesh is sound, the helix on it is the helix asked for,
// the caps are the turned profile, the gloss layer's colour arithmetic inverts, the tracer's shader still generates for
// every hero, and the motion is the page's.
//   node projects/yascuts-pole/test-model.mjs
import { buildPole, POLE, MAT, bandAt, capOutline, CAP, periodOf } from './model.js';
import { pigmentFor, underCoat, GLOSS_WGSL } from './gloss.wgsl.js';
import { tracerWGSL, ptLayout } from '../yas-y-background/tracer.js';
import { stateAt, palette, flatPalette, BODIES, ENAMELS, LIVE, LIGHTS, CAMERA, WALL, HALF_W, HALF_H, REACH, HEIGHT, ROLL, INTRO_END, LOOP_SEC, FRAMES, FPS, METRICS, lin } from './stage.js';
import { INTRO } from './site/timeline.js';

let failed = 0, passed = 0;
const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`  FAIL  ${name}${detail ? `   (${detail})` : ''}`); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- the mesh -----------------------------------------------------------------------------------------------------
const m = buildPole(), nTri = m.indices.length / 3, P = m.positions, N = m.normals;
ok('the mesh has no bad number', P.every(Number.isFinite) && N.every(Number.isFinite));
ok('every index points at a vertex', m.indices.every((i) => i < m.count));
ok('one material per triangle, all known', m.mats.length === nTri && m.mats.every((t) => Object.values(MAT).includes(t)));
let unit = true; for (let i = 0; i < N.length; i += 3) if (!near(Math.hypot(N[i], N[i + 1], N[i + 2]), 1, 1e-4)) unit = false;
ok('every normal is a unit vector', unit);
let top = -Infinity, bot = Infinity, wide = 0;
for (let i = 0; i < P.length; i += 3) { top = Math.max(top, P[i + 1]); bot = Math.min(bot, P[i + 1]); wide = Math.max(wide, Math.hypot(P[i], P[i + 2])); }
ok('it stands centred, as tall and as wide as the profile says', near(top, m.height / 2, 1e-6) && near(bot, -m.height / 2, 1e-6) && near(wide, m.radius, 2e-3), `${bot.toFixed(4)} … ${top.toFixed(4)}, widest ${wide.toFixed(4)}`);
// every triangle: its area, and on the drum its place against the helix asked for
let flat = 0, wrongBand = 0, drumTris = 0, inward = 0;
const cnt = { [MAT.metal]: 0, [MAT.black]: 0, [MAT.gold]: 0, [MAT.ivory]: 0 };
for (let t = 0; t < nTri; t++) {
  const [a, b, c] = [0, 1, 2].map((k) => m.indices[t * 3 + k]), p = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const A = p(a), Bv = p(b), C = p(c), e1 = Bv.map((v, i) => v - A[i]), e2 = C.map((v, i) => v - A[i]);
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], area = Math.hypot(...cr) / 2;
  cnt[m.mats[t]]++;
  if (area < 1e-12) { flat++; continue; }
  if (m.mats[t] !== MAT.metal) {
    drumTris++;
    // the middle of the triangle, pushed onto the drum: the helix there must be this triangle's enamel
    const g = A.map((v, i) => (v + Bv[i] + C[i]) / 3), ang = Math.atan2(g[0], g[2]);
    if (Math.abs(g[1]) < POLE.L / 2 - 0.02 && bandAt(ang < 0 ? ang + 2 * Math.PI : ang, g[1]) !== m.mats[t]) wrongBand++;
    for (const i of [a, b, c]) if (N[i * 3] * P[i * 3] + N[i * 3 + 2] * P[i * 3 + 2] <= 0) inward++;
  }
}
ok('no triangle is flat', flat === 0, `${flat} of ${nTri}`);
ok('every drum triangle wears the enamel the helix puts there', wrongBand === 0, `${wrongBand} of ${drumTris}`);
ok('the drum\'s normals point out', inward === 0);
ok('all four materials are there', Object.values(cnt).every((n) => n > 100), JSON.stringify(cnt));
// the bands' shares of the drum's surface are the widths asked for (gold w1, ivory w2)
{
  let gold = 0, ivory = 0, all = 0;
  for (let i = 0; i < 400; i++) for (let j = 0; j < 400; j++) {
    const b = bandAt(2 * Math.PI * (i + 0.5) / 400, -POLE.L / 2 + POLE.L * (j + 0.5) / 400); all++;
    if (b === MAT.gold) gold++; else if (b === MAT.ivory) ivory++;
  }
  // the pinstripe is stitched: of its width, only the dashes are ivory
  ok('gold and ivory take the shares asked for', near(gold / all, POLE.bands.w1, 0.004) && near(ivory / all, POLE.bands.w2 * POLE.stitch.fill, 0.002), `${(gold / all).toFixed(4)}, ${(ivory / all).toFixed(4)}`);
}
// the stitches: walking along the pinstripe, the enamel changes `turn` times to ivory in one turn of the drum, and a
// dash's end crosses the line square (what makes it a stitch and not a slanted chip)
{
  const B = POLE.bands, per = periodOf(), th = B.lead * Math.PI / 180;
  // along the line at `across` (0 its lower edge, 1 its upper): the height at angle a, and the enamel there
  const yOn = (across, a) => (1 + B.off2 + across * B.w2 - B.starts * a / (2 * Math.PI)) * per;
  const N = 20000, at = (across, i) => bandAt(2 * Math.PI * i / N, yOn(across, 2 * Math.PI * i / N));
  let starts = 0, ivory = 0;
  for (let i = 0; i < N; i++) { if (at(0.5, i) === MAT.ivory) { ivory++; if (at(0.5, i - 1) !== MAT.ivory) starts++; } }
  ok('one turn of the drum carries the stitches asked for, each its share long', starts === POLE.stitch.turn && near(ivory / N, POLE.stitch.fill, 0.002), `${starts} stitches, ${(ivory / N).toFixed(4)} ivory`);
  ok('the whole of that walk is on the drum', Math.abs(yOn(0.5, 0)) < POLE.L / 2 && Math.abs(yOn(0.5, 2 * Math.PI)) < POLE.L / 2);
  // one dash's leading end, found near the line's lower edge and near its upper edge: the two points, on the drum
  // laid out flat (round the drum, up the drum), are joined by a line square to the helix
  const endAt = (across) => { for (let i = 1; i < N; i++) if (at(across, i) === MAT.ivory && at(across, i - 1) !== MAT.ivory) { const a = 2 * Math.PI * (i - 0.5) / N; return [POLE.R * a, yOn(across, a)]; } };
  const lo = endAt(0.02), hi = endAt(0.98), cut = [hi[0] - lo[0], hi[1] - lo[1]], along = [Math.cos(th), -Math.sin(th)];
  const cosine = (cut[0] * along[0] + cut[1] * along[1]) / Math.hypot(...cut);
  ok('a stitch is cut square across the line', Math.abs(cosine) < 0.03, `cosine ${cosine.toFixed(4)}`);
  ok('a whole number of facets to a stitch, and of stitches to a band', Number.isInteger(POLE.around / POLE.stitch.turn) && Number.isInteger(POLE.stitch.turn / B.starts));
}
// the turned profile: continuous, its normals unit-able and square to the profile on its arcs, its ends where the
// drum needs them
{
  const c = capOutline(); let gap = 0, zero = 0;
  for (let i = 1; i < c.length; i++) gap = Math.max(gap, Math.hypot(c[i].r - c[i - 1].r, c[i].y - c[i - 1].y));
  for (const q of c) if (Math.hypot(q.nr, q.ny) < 0.5) zero++;
  ok('the cap\'s profile has no jump and no missing normal', gap < 0.22 && zero === 0, `largest step ${gap.toFixed(3)}`);
  ok('it starts on the axis and ends inside the drum\'s skin', c[0].r === 0 && c[c.length - 1].r < 1 && near(c[c.length - 1].y, -CAP.below, 1e-9));
  ok('its height and reach are the ones declared', near(Math.max(...c.map((q) => q.y)), CAP.above, 1e-9) && near(Math.max(...c.map((q) => q.r)), CAP.reach, 1e-9));
}

// ---- the gloss layer's arithmetic ---------------------------------------------------------------------------------
{
  const gold = lin('#e2a93a'), pig = pigmentFor(gold), back = underCoat(pig);
  ok('a pigment and its varnished look invert', back.every((v, i) => near(v, gold[i], 1e-6)));
  ok('the pigment is lighter than its varnished look', pig.every((v, i) => v >= gold[i] - 1e-9));
  const sat = (c) => (Math.max(...c) - Math.min(...c)) / Math.max(...c);
  ok('varnish deepens a colour: darker and more saturated', sat(underCoat([0.6, 0.4, 0.2])) > sat([0.6, 0.4, 0.2]) && underCoat([0.6, 0.4, 0.2])[0] < 0.6);
  ok('a white stays white under the coat (to a few per cent)', near(underCoat([1, 1, 1])[0], 1, 0.03), `${underCoat([1, 1, 1])[0].toFixed(3)}`);
  const pal = palette();
  ok('the palette has a body per enamel and the wall last, bare', pal.length === BODIES.length * 4 && pal[pal.length - 1] === 0 && pal[3] === 1);
}

// ---- the tracer's shader ------------------------------------------------------------------------------------------
{
  const hero1 = tracerWGSL({ lights: 7 }), hero3 = tracerWGSL({ lights: 7, metal: true });
  const pole = tracerWGSL({ lights: LIGHTS.length, metal: true, gloss: BODIES.length, wall: true, glossWGSL: GLOSS_WGSL });
  ok('Hero 1\'s shader carries none of the new parts', !/gloss|U\.wall|curMat|metal_f/.test(hero1));
  ok('Hero 3\'s shader has its metal and none of the gloss or the wall', /metal_f/.test(hero3) && /curMat = tr\.w/.test(hero3) && !/gloss|U\.wall/.test(hero3));
  ok('the pole\'s shader has the gloss layer, the palette and the wall', /fn gloss_f/.test(pole) && new RegExp(`pal: array<vec4f, ${BODIES.length}>`).test(pole) && /U\.wall/.test(pole) && new RegExp(`curMat = ${BODIES.length + 1}u`).test(pole));
  ok('no template hole was left in any of them', ![hero1, hero3, pole].some((s) => /undefined|\$\{/.test(s)));
  const L = ptLayout({ metal: true, gloss: BODIES.length, wall: true });
  ok('the optional uniforms follow one another', L.metal === 40 && L.pal === 44 && L.wall === 44 + BODIES.length * 4 && L.bytes % 16 === 0 && L.bytes >= L.floats * 4);
  ok('with nothing switched on the layout is the heroes\'', ptLayout().floats === 40 && ptLayout({ metal: true }).metal === 40);
}

// ---- the stage and the motion -------------------------------------------------------------------------------------
{
  const K = INTRO, t1 = K.hold, t2 = t1 + K.snap, t3 = t2 + K.travel, rad = Math.PI / 180;
  ok('the film opens zoomed and the zoom has let go by the end of the snap', near(stateAt(0).zoom, K.scale, 1e-9) && near(stateAt(t1).zoom, K.scale, 1e-9) && near(stateAt(t2).zoom, 1, 1e-9));
  ok('at rest the whole pole is inside the frame, with air round it', HEIGHT / 2 < 0.9 * HALF_H && REACH < 0.5 * HALF_W, `${(HEIGHT / 2 / HALF_H).toFixed(2)} of the half height`);
  ok('zoomed, the drum still fits across the frame', K.scale * POLE.R < 0.85 * HALF_W, `${(K.scale * POLE.R / HALF_W).toFixed(2)} of the half width`);
  ok('the pole clears the wall', -REACH > WALL.z + 0.1);
  // it rolls: over the travel it turns its own spin plus the roller's turn
  const turned = (stateAt(t3).yaw - stateAt(t2).yaw) * rad;
  ok('over the travel it turns its own spin plus the roll', near(turned, K.spinIntro * K.travel + K.roll * ROLL, 1e-6), `${turned.toFixed(3)} rad`);
  // sampled finely: it only ever turns one way, the zoom only ever lets go, nothing jumps
  let back = 0, zoomUp = 0, jump = 0, fastest = 0, prev = stateAt(0);
  for (let t = 1 / 600; t <= INTRO_END + LOOP_SEC; t += 1 / 600) {
    const s = stateAt(t);
    if (s.yaw < prev.yaw - 1e-9) back++;
    if (s.zoom > prev.zoom + 1e-9) zoomUp++;
    if (Math.abs(s.zoom - prev.zoom) > 0.12) jump++;
    fastest = Math.max(fastest, (s.yaw - prev.yaw) * rad * 600);
    prev = s;
  }
  ok('it never turns backwards, the zoom never grabs again, nothing jumps', back === 0 && zoomUp === 0 && jump === 0, `${back} ${zoomUp} ${jump}`);
  // the wagon-wheel limit at the film's frame rate: less than half a band between two frames, at its fastest
  ok('its fastest turn cannot alias at the film\'s frame rate', fastest / FPS * POLE.bands.starts / (2 * Math.PI) < 0.5, `${(fastest / FPS * POLE.bands.starts / (2 * Math.PI)).toFixed(2)} of a band per frame`);
  // the film is whole frames, and the idle loop closes on the helix
  ok('the intro and the loop are whole numbers of frames', near(INTRO_END * FPS, FRAMES.intro, 1e-9) && near(LOOP_SEC * FPS, FRAMES.loop, 1e-9), `${INTRO_END * FPS}, ${LOOP_SEC * FPS}`);
  const a = stateAt(INTRO_END).yaw, b = stateAt(INTRO_END + LOOP_SEC).yaw;
  ok('one loop turns the helix exactly one band on', near(b - a, 360 / POLE.bands.starts, 1e-6), `${(b - a).toFixed(6)} deg`);
  ok('the loop starts at rest: the idle spin, the zoom let go', near((stateAt(INTRO_END + 0.001).yaw - stateAt(INTRO_END).yaw) * rad / 0.001, K.spinIdle, 1e-3) && stateAt(INTRO_END).zoom === 1);
  ok('every lamp stands in front of the wall and is aimed', LIGHTS.every((L) => L.centre[2] > WALL.z && Math.hypot(...L.aim.map((v, i) => v - L.centre[i])) > 0.3));
  // A lamp is a one-sided panel: the whole pole must be on its lit side, or the pole would show a false end where it
  // crossed the lamp's plane (Hero 2's trap). The pole's furthest reach towards a lamp's plane is one of its eight
  // corners as a box (± reach, ± half height, ± reach).
  ok('the whole pole is on every lamp\'s lit side', LIGHTS.every((L) => {
    const d = L.aim.map((v, i) => v - L.centre[i]), l = Math.hypot(...d), n = d.map((v) => v / l);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const p = [sx * REACH, sy * HEIGHT / 2, sz * REACH];
      if ((p[0] - L.centre[0]) * n[0] + (p[1] - L.centre[1]) * n[1] + (p[2] - L.centre[2]) * n[2] < 0.02) return false;
    }
    return true;
  }));
  // The lighting's rule: no lamp draws a hard upright edge on the face of the drum (stage.js LIGHTS: a stripe crossing
  // such an edge makes a corner that can only run straight up it). What the coat at angle a mirrors of a lamp to the
  // camera, as a share of the lamp's full brightness, is followed across the face (the middle nine tenths of the
  // drum's width; the outline is where a hard line belongs) at three heights: nowhere may it change by more than a
  // quarter of the lamp's full brightness within a hundredth of the drum's width.
  const sub = (p, q) => p.map((v, i) => v - q[i]), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], unit = (p) => { const l = Math.hypot(...p); return p.map((v) => v / l); };
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const smooth = (e0, e1, x) => { const u = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return u * u * (3 - 2 * u); };
  const mirrored = (L, a, y) => {
    const p = [POLE.R * Math.sin(a), y, POLE.R * Math.cos(a)], n = [Math.sin(a), 0, Math.cos(a)], v = unit(sub(CAMERA.eye, p));
    const r = n.map((c, i) => 2 * dot(n, v) * c - v[i]);
    const nl = unit(sub(L.aim, L.centre)), dn = dot(r, nl);
    if (dn >= 0) return 0;                                             // the lamp shines one way
    const t = dot(sub(L.centre, p), nl) / dn;
    if (t <= 0) return 0;
    const q = sub(p.map((c, i) => c + r[i] * t), L.centre);
    const across = unit(cross(Math.abs(nl[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], nl)), up = unit(cross(nl, across));   // as lights.js lays a lamp out
    const s = dot(q, across) / (L.size[0] / 2), w = dot(q, up) / (L.size[1] / 2);
    if (Math.abs(s) > 1 || Math.abs(w) > 1) return 0;
    const soft = Math.max(L.soft, 1e-3);
    return (1 - smooth(1 - soft, 1, Math.abs(s))) * (1 - smooth(1 - soft, 1, Math.abs(w))) * (L.ramp[0] + (L.ramp[1] - L.ramp[0]) * (s * 0.5 + 0.5)) / Math.max(...L.ramp);
  };
  let steepest = 0, rail = '', onFace = 0;
  for (const L of LIGHTS) for (const y of [-0.5, 0, 0.5]) {
    let before = null;
    for (let i = -450; i <= 450; i++) {                                // x across the drum in thousandths of its radius
      const now = mirrored(L, Math.asin(i / 500), y);
      if (now > 0.05) onFace++;
      if (before !== null && Math.abs(now - before) * 10 > steepest) { steepest = Math.abs(now - before) * 10; rail = L.name; }   // per hundredth of the width
      before = now;
    }
  }
  ok('no lamp draws a hard upright edge on the face of the drum', steepest < 0.25 && onFace > 100, `steepest ${steepest.toFixed(3)} of a lamp's brightness in a hundredth of the width (${rail})`);
  // The stitches at the film's frame rate. At rest and in the opening a stitch moves well under half its pitch between
  // two frames, so it is seen to travel. In the middle of the roll it moves several pitches a frame and the shutter
  // (half a frame) smears it over more than one: a plain line, as it should be at that speed. Between the two, while
  // the roll gathers and sheds its speed, the stitches can strobe: that is kept to a moment (frames counted).
  const pitch = 360 / POLE.stitch.turn, perFrame = (f) => stateAt((f + 1) / FPS).yaw - stateAt(f / FPS).yaw;
  let strobing = 0, peak = 0;
  for (let f = 0; f < FRAMES.intro + FRAMES.loop - 1; f++) { const d = perFrame(f); peak = Math.max(peak, d); if (d > pitch / 2 && d / 2 < pitch) strobing++; }
  ok('a stitch is seen to travel in the opening and at rest', perFrame(3) < 0.3 * pitch && perFrame(FRAMES.intro + 5) < 0.1 * pitch, `${(perFrame(3) / pitch).toFixed(2)} and ${(perFrame(FRAMES.intro + 5) / pitch).toFixed(2)} of a pitch a frame`);
  ok('at the roll\'s fastest the stitches smear into a line, and strobe only for a moment on the way', peak / 2 > pitch && strobing < 40, `${strobing} frames, peak ${(peak / pitch).toFixed(1)} pitches a frame`);
  // What the page is told of the paint (LIVE, written into pole.json) must BE the model's paint: the enamel worked
  // out from those numbers alone, as the page's shader does it, against bandAt at ten thousand places on the drum.
  {
    const Q = LIVE.pole, fr = (x) => x - Math.floor(x);
    const told = (a, y) => {
      const f = fr(Q.starts * a / (2 * Math.PI) + y / Q.period);
      if (f < Q.gold) return MAT.gold;
      const across = (f - Q.line[0]) / Q.line[1];
      return across >= 0 && across < 1 && fr((a - across * Q.lean) * Q.stitches / (2 * Math.PI)) < Q.stitch ? MAT.ivory : MAT.black;
    };
    let wrong = 0, seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 10000; i++) { const a = rnd() * 2 * Math.PI, y = (rnd() - 0.5) * POLE.L; if (told(a, y) !== bandAt(a, y)) wrong++; }
    // (a point within a hair of an edge can fall either side of it in two ways of doing the same sum)
    ok('what the page is told of the paint is the model\'s paint', wrong <= 3, `${wrong} of 10000 places differ`);
    ok('the enamels\' shares the page is told add to the whole drum', near(LIVE.shares[0] + LIVE.shares[1] + LIVE.shares[2], 1, 1e-12) && near(LIVE.shares[1], POLE.bands.w1, 1e-12));
    ok('the camera the page is told is the stage\'s', LIVE.camera.distance === CAMERA.eye[2] && near(LIVE.camera.tan, HALF_H / CAMERA.eye[2], 1e-12));
    // a light pass: the pole wearing ONE enamel all over (every coated body is that enamel), the wall left its own
    const whole = palette();
    ok('a light pass wears one enamel all over and leaves the wall its own', ENAMELS.length === 3 && ENAMELS.every((_, k) => {
      const p = flatPalette(k);
      return [0, 1, 2].every((j) => [0, 1, 2, 3].every((c) => p[j * 4 + c] === whole[k * 4 + c])) && [0, 1, 2, 3].every((c) => p[12 + c] === whole[12 + c]);
    }));
  }
  ok('the period is the lead shared between the starts', near(periodOf(), 2 * Math.PI * POLE.R * Math.tan(POLE.bands.lead * Math.PI / 180) / POLE.bands.starts, 1e-12));
  ok('the metrics the page gets are the model\'s', near(METRICS.height * 2 * HALF_H, m.height, 1e-9) && near(METRICS.reach * 2 * HALF_H, m.radius, 2e-3) && METRICS.frames.loop === FRAMES.loop);
}

console.log(failed ? `\n${failed} failed, ${passed} passed` : `all ok (${passed} checks): ${nTri} triangles, ${m.count} vertices`);
process.exit(failed ? 1 : 0);
