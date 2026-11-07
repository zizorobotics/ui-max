// Pen: handwriting as movement, after the kinematic theory of rapid human movements (Plamondon's sigma-lognormal model).
//
// A stroke is a plan: where the pen lands and a chain of virtual targets. The pen makes one quick movement toward each
// target; a movement's speed rises and falls as a lognormal curve in time while its direction turns steadily along a
// circular arc, and the movements overlap: the next one starts before the last has ended, so the pen cuts every corner of
// the plan and never quite reaches a target. More overlap: rounder, more fluent writing. A target can carry a pressure, and
// the pen's speed is known everywhere, so the ink can follow the movement too.
//
//   fitPlan(points, { overlap, sigma })   a plan whose movements retrace a drawn centre line: the targets are pushed past
//                                         each corner, and each arc bent, until the rounded path runs through the drawing
//   vary(plan, rng, { place, time, turn, spread })   the plan as a hand repeats it: the targets a little elsewhere (a smooth
//                                         drift along the stroke), each movement a little early or late, more or less curved
//   joinPlans(a, b)                       one plan: b's movements follow a's without the pen lifting in between
//   runPlan(plan, { step } | { dt })      → { pts: [[x, y]], speed, t, pressure }: the pen's path, sampled finely enough for
//                                         its curves, or at equal times (dt) for marks that spread apart where the pen is fast
//
// Units are the caller's (lettering's 10-unit cap grid). Time is in units of one movement (every movement's log-time delay
// is 0, its spread sigma), so a plan's shape depends only on how much the movements overlap. Pure: node runs it in tests.

const SQ2 = Math.SQRT2, SQ2PI = Math.sqrt(2 * Math.PI), D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth01 = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const clampTurn = (t) => clamp(t, -1.8 * Math.PI, 1.8 * Math.PI);

// erf to 1.5e-7 (Abramowitz and Stegun 7.1.26)
function erf(x) {
  const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
}

// how long a movement takes: the middle 95 % of its lognormal
export const spanOf = (sigma) => Math.exp(2 * sigma) - Math.exp(-2 * sigma);
// when a movement is fastest (the lognormal's mode), after it starts
const modeOf = (sigma) => Math.exp(-sigma * sigma);

// a compiled movement: t0 (it starts), sigma (its spread in log time), th0 (its first direction), dth (how far it turns,
// radians), D (its length along the arc). share: how much of it is done by time t; rate: how fast that share grows
const share = (c, t) => { const d = t - c.t0; return d <= 0 ? 0 : 0.5 * (1 + erf(Math.log(d) / (c.sigma * SQ2))); };
const rate = (c, t) => { const d = t - c.t0; if (d <= 0) return 0; const z = Math.log(d) / c.sigma; return Math.exp(-0.5 * z * z) / (c.sigma * SQ2PI * d); };
// where the movement has taken the pen when share L of it is done
function along(c, L) {
  if (Math.abs(c.dth) < 1e-6) return [c.D * L * Math.cos(c.th0), c.D * L * Math.sin(c.th0)];
  const k = c.D / c.dth, a = c.th0 + c.dth * L;
  return [k * (Math.sin(a) - Math.sin(c.th0)), k * (Math.cos(c.th0) - Math.cos(a))];
}

// plan → movements: each runs from the last target (the landing point for the first) to its own along an arc turning by
// `turn`; done whole, they add up to the last target exactly
function compile(plan) {
  let [px, py] = plan.start;
  return plan.moves.map((m) => {
    const dx = m.to[0] - px, dy = m.to[1] - py, c = Math.hypot(dx, dy), a = Math.atan2(dy, dx), th = clampTurn(m.turn ?? 0);
    px = m.to[0]; py = m.to[1];
    return { t0: m.t0, sigma: m.sigma, th0: a - th / 2, dth: th, D: Math.abs(th) < 1e-6 ? c : c * (th / 2) / Math.sin(th / 2) };
  });
}

// the pen at time t: x, y, speed, and progress (the movements' shares summed: k when the pen is about at target k)
function stateAt(start, comps, t) {
  let x = start[0], y = start[1], vx = 0, vy = 0, prog = 0;
  for (const c of comps) {
    if (t <= c.t0) continue;
    const L = share(c, t), [dx, dy] = along(c, L), r = c.D * rate(c, t), a = c.th0 + c.dth * L;
    x += dx; y += dy; vx += r * Math.cos(a); vy += r * Math.sin(a); prog += L;
  }
  return [x, y, Math.hypot(vx, vy), prog];
}

// runPlan(plan, { step, dt }) → { pts, speed, t, pressure }. step: no sampled step longer than this (units); dt: samples at
// equal times instead (each one a mark of the pen, closer together where it moves slowly). pressure: the targets' own
// pressures (p0 where the pen lands, p at each target), followed by progress
export function runPlan(plan, { step = 0.1, dt = null } = {}) {
  const comps = compile(plan), pr = [plan.p0 ?? 1, ...plan.moves.map((m) => m.p ?? 1)];
  if (!comps.length) return { pts: [plan.start.slice(0, 2)], speed: [0], t: [0], pressure: [pr[0]] };
  let tA = Infinity, tB = -Infinity;
  for (const c of comps) { tA = Math.min(tA, c.t0); tB = Math.max(tB, c.t0 + Math.exp(3.7 * c.sigma)); }
  const at = (t) => [t, ...stateAt(plan.start, comps, t)];
  let S;
  if (dt) {
    S = [];
    for (let t = tA; t < tB - 1e-9; t += dt) S.push(at(t));
    S.push(at(tB));
  } else {
    // where each movement does its work (its quantiles in log time), then halved until no step is longer than `step`
    const ts = [tA, tB];
    for (const c of comps) for (let z = -3.2; z < 3.25; z += 0.4) ts.push(c.t0 + Math.exp(c.sigma * z));
    S = [...new Set(ts)].filter((t) => t >= tA && t <= tB).sort((a, b) => a - b).map(at);
    for (let pass = 0; pass < 8; pass++) {
      const out = [S[0]];
      let split = false;
      for (let i = 1; i < S.length; i++) {
        const a = S[i - 1], b = S[i];
        if (Math.hypot(b[1] - a[1], b[2] - a[2]) > step && b[0] - a[0] > 1e-7) { out.push(at((a[0] + b[0]) / 2)); split = true; }
        out.push(b);
      }
      S = out;
      if (!split) break;
    }
  }
  const pressure = S.map((s) => { const k = Math.min(Math.floor(s[4]), pr.length - 2), f = clamp(s[4] - k, 0, 1); return pr[k] + (pr[k + 1] - pr[k]) * f; });
  return { pts: S.map((s) => [s[1], s[2]]), speed: S.map((s) => s[3]), t: S.map((s) => s[0]), pressure };
}

// ---- fitting a plan to a drawn line --------------------------------------------------------------------------------
const polyLength = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; };

// the line at even steps h along its length (both ends kept), each point with the pressure interpolated there
function resample(pts, prs, h) {
  const q = [pts[0].slice(0, 2)], qp = [prs ? prs[0] : 1];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = h - carry;
    while (s <= L + 1e-12) {
      const f = L > 0 ? s / L : 0;
      q.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      qp.push(prs ? prs[i - 1] + (prs[i] - prs[i - 1]) * f : 1);
      s += h;
    }
    carry = L - (s - h);
  }
  const e = pts[pts.length - 1], l = q[q.length - 1];
  if (Math.hypot(e[0] - l[0], e[1] - l[1]) > h * 0.35) { q.push(e.slice(0, 2)); qp.push(prs ? prs[prs.length - 1] : 1); }
  else { q[q.length - 1] = e.slice(0, 2); qp[qp.length - 1] = prs ? prs[prs.length - 1] : 1; }
  return { q, qp };
}

// the closest point of a run to P among the samples timed ta..tb (and the segments between them)
function nearestIn(run, P, ta, tb) {
  let best = null, bd = Infinity;
  const { pts, t } = run;
  let i0 = 0;
  while (i0 < t.length - 1 && t[i0 + 1] < ta) i0++;
  for (let i = i0; i < pts.length - 1 && t[i] <= tb; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const f = L2 > 0 ? clamp(((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / L2, 0, 1) : 0;
    const x = a[0] + dx * f, y = a[1] + dy * f, d = Math.hypot(P[0] - x, P[1] - y);
    if (d < bd) { bd = d; best = [x, y]; }
  }
  return best;
}

// the furthest any point of `q` lies from the run's path
function hausdorffTo(q, run) {
  let worst = 0;
  const P = run.pts;
  for (const p of q) {
    let bd = Infinity;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      const f = L2 > 0 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1) : 0;
      bd = Math.min(bd, Math.hypot(p[0] - a[0] - dx * f, p[1] - a[1] - dy * f));
    }
    if (P.length === 1) bd = Math.hypot(p[0] - P[0][0], p[1] - P[0][1]);
    worst = Math.max(worst, bd);
  }
  return worst;
}

// fitPlan(points, { overlap, sigma, stop, corner, maxTurn, fit, iterations, tolerance, pressure }) → { start, p0, moves, err }.
// The line is cut where it turns sharply (corner: degrees within ~0.7 units), then into the longest pieces one circular arc
// follows within `fit` units, at most maxTurn degrees each: one movement per piece. Movements overlap by
// `overlap` where the line runs on smoothly; into a sharp corner the pen slows (stop: how far toward a halt at a right
// angle, 0..1), as a hand does at a cusp. Then the plan is run and corrected `iterations` times: each target moves by what
// its rounded corner misses, each arc bends toward its piece's middle. err: the furthest the drawn line lies from the pen's
// path. pressure: one per point, carried by the targets.
export function fitPlan(src, { overlap = 0.45, sigma = 0.3, stop = 0.8, corner = 55, maxTurn = 100, fit = 0.05, iterations = 10, tolerance = 0.04, pressure = null } = {}) {
  const pts = src.map((p) => [p[0], p[1]]);
  const total = polyLength(pts), span = spanOf(sigma), ov = clamp(overlap, 0, 0.8);
  if (pts.length < 2 || total < 1e-6) return { start: pts[0], p0: pressure?.[0] ?? 1, moves: [], err: 0 };
  const h = Math.min(0.12, total / 16);
  const { q, qp } = resample(pts, pressure, h);
  const n = q.length;
  const dir = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    let a = Math.atan2(q[i + 1][1] - q[i][1], q[i + 1][0] - q[i][0]);
    if (i) { while (a - dir[i - 1] > Math.PI) a -= 2 * Math.PI; while (a - dir[i - 1] < -Math.PI) a += 2 * Math.PI; }
    dir[i] = a;
  }
  // corners: most of a sharp turn happens within ±w steps of one point; the sharpest single step marks it
  const w = Math.max(1, Math.round(0.35 / h)), corners = new Set();
  for (let i = 1; i < n - 1; i++) {
    if (Math.abs(dir[Math.min(n - 2, i + w - 1)] - dir[Math.max(0, i - w)]) < corner * D2R) continue;
    let best = i, bv = -1;
    for (let k = Math.max(1, i - w); k <= Math.min(n - 2, i + w); k++) { const v = Math.abs(dir[k] - dir[k - 1]); if (v > bv) { bv = v; best = k; } }
    corners.add(best);
    i = best + w;
  }
  // pieces: from corner to corner, each run cut into the longest pieces a circular arc follows within `fit` units (and
  // turning at most maxTurn): one movement draws one arc
  const turnOf = (a, b, ca, cb) => {
    const i0 = Math.min(a + (ca ? 1 : 0), b - 1), i1 = Math.max(b - 1 - (cb ? 1 : 0), i0), steps = i1 - i0 + 1;
    return steps > 1 ? (dir[i1] - dir[i0]) * steps / (steps - 1) : 0;
  };
  const arcMiss = (a, b, ca, cb) => {
    const th = turnOf(a, b, ca, cb), c = compile({ start: q[a], moves: [{ to: q[b], turn: th, t0: 0, sigma }] })[0];
    let worst = 0;
    for (let j = 1; j < 8; j++) {
      const i = a + Math.round((b - a) * j / 8), [dx, dy] = along(c, (i - a) / (b - a));
      worst = Math.max(worst, Math.hypot(q[a][0] + dx - q[i][0], q[a][1] + dy - q[i][1]));
    }
    return { worst, th };
  };
  const hard = [0, ...[...corners].sort((x, y) => x - y), n - 1], B = [0];
  for (let s = 0; s + 1 < hard.length; s++) {
    const s0 = hard[s], s1 = hard[s + 1];
    let a = s0;
    while (a < s1) {
      let good = Math.min(a + 2, s1);
      for (let b = good; b <= s1; b++) {
        const m = arcMiss(a, b, corners.has(a), corners.has(b));
        if (b > a + 2 && (m.worst > fit || Math.abs(m.th) > maxTurn * D2R)) break;
        good = b;
      }
      if (s1 - good < 2) good = s1;   // no sliver at the end of a run
      B.push(good);
      a = good;
    }
  }
  const K = B.length - 1, Q = [], M = [], dIn = [], dOut = [];
  const plan = { start: q[0].slice(), p0: qp[0], moves: [] };
  for (let k = 0; k < K; k++) {
    // a piece's own directions, a step in from a corner (the step across a corner belongs to neither side)
    const a = B[k], b = B[k + 1], i0 = Math.min(a + (corners.has(a) ? 1 : 0), b - 1), i1 = Math.max(b - 1 - (corners.has(b) ? 1 : 0), i0);
    const steps = i1 - i0 + 1;
    let turn = steps > 1 ? (dir[i1] - dir[i0]) * steps / (steps - 1) : 0;
    dIn.push(dir[i0]); dOut.push(dir[i1]);
    Q.push(q[b]); M.push(q[Math.round((a + b) / 2)]);
    plan.moves.push({ to: q[b].slice(), turn: clampTurn(turn), t0: 0, sigma, p: qp[b] });
  }
  // when each movement starts: the pause after movement k shrinks with the overlap and grows with the corner's angle
  const gaps = [];
  for (let k = 0; k < K; k++) {
    let jt = 0;
    if (k + 1 < K) { jt = dIn[k + 1] - dOut[k]; while (jt > Math.PI) jt -= 2 * Math.PI; while (jt < -Math.PI) jt += 2 * Math.PI; }
    gaps.push((1 - ov * (1 - clamp(stop, 0, 1) * smooth01(Math.abs(jt) / (100 * D2R)))) * span);
    if (k + 1 < K) plan.moves[k + 1].t0 = plan.moves[k].t0 + gaps[k];
  }
  // run, then correct: the pen passes a target's corner between the two movements' peaks
  const peak = (k) => plan.moves[k].t0 + modeOf(sigma);
  let run = null;
  for (let it = 0; it < iterations; it++) {
    run = runPlan(plan, { step: h });
    let worst = 0;
    for (let k = 0; k < K; k++) {
      const lo = k ? plan.moves[k - 1].to : plan.start, hi = plan.moves[k].to, cx = hi[0] - lo[0], cy = hi[1] - lo[1], c = Math.hypot(cx, cy);
      const pm = nearestIn(run, M[k], peak(k) - (k ? gaps[k - 1] : span) / 2, peak(k) + gaps[k] / 2);
      if (c > 1e-6 && pm) {
        // an arc turning positively bulges toward (cy, -cx) by about chord × turn / 8
        const dev = ((M[k][0] - pm[0]) * cy - (M[k][1] - pm[1]) * cx) / c;
        plan.moves[k].turn = clampTurn(plan.moves[k].turn + clamp(0.7 * 8 * dev / c, -0.35, 0.35));
        worst = Math.max(worst, Math.hypot(M[k][0] - pm[0], M[k][1] - pm[1]));
      }
      if (k === K - 1) continue;   // the last target is where the pen stops: reached exactly
      const pq = nearestIn(run, Q[k], peak(k), peak(k + 1));
      if (!pq) continue;
      const rx = Q[k][0] - pq[0], ry = Q[k][1] - pq[1];
      worst = Math.max(worst, Math.hypot(rx, ry));
      plan.moves[k].to[0] += 0.85 * rx; plan.moves[k].to[1] += 0.85 * ry;
    }
    if (worst < tolerance) break;
  }
  run = runPlan(plan, { step: h });
  return { ...plan, err: hausdorffTo(q, run) };
}

// ---- a hand repeating a plan ------------------------------------------------------------------------------------------
function gauss(rng) { const u = Math.max(rng(), 1e-12), v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// vary(plan, rng, { place, time, turn, spread }): place moves the landing point and the targets (units; neighbours drift
// together, as a hand's error does), time stretches or shortens each pause between movements (× 1 ± time), turn bends each
// arc (degrees), spread changes each movement's lognormal (× 1 ± spread). Same rng state, same plan.
export function vary(plan, rng, { place = 0, time = 0, turn = 0, spread = 0 } = {}) {
  const rho = 0.6, kick = Math.sqrt(1 - rho * rho);
  let ex = gauss(rng), ey = gauss(rng);
  const start = [plan.start[0] + place * ex, plan.start[1] + place * ey];
  let t = plan.moves.length ? plan.moves[0].t0 : 0;
  const moves = plan.moves.map((m, k) => {
    if (k) t += (m.t0 - plan.moves[k - 1].t0) * Math.max(0.25, 1 + time * gauss(rng));
    ex = rho * ex + kick * gauss(rng); ey = rho * ey + kick * gauss(rng);
    return { ...m, to: [m.to[0] + place * ex, m.to[1] + place * ey], t0: t, turn: clampTurn((m.turn ?? 0) + turn * D2R * gauss(rng)), sigma: m.sigma * Math.max(0.5, 1 + spread * gauss(rng)) };
  });
  return { ...plan, start, moves };
}

// joinPlans(a, b, { gap }): the pen goes on from a's last target to b's landing point and through b's plan without lifting
export function joinPlans(a, b, { gap = null } = {}) {
  if (!a.moves.length) return b;
  const last = a.moves[a.moves.length - 1], g = gap ?? (a.moves.length > 1 ? last.t0 - a.moves[a.moves.length - 2].t0 : 0.7 * spanOf(last.sigma));
  const bridge = { to: b.start.slice(), turn: 0, t0: last.t0 + g, sigma: last.sigma, p: b.p0 ?? 1 };
  const shift = bridge.t0 + g - (b.moves[0]?.t0 ?? 0);
  return { start: a.start, p0: a.p0, moves: [...a.moves, bridge, ...b.moves.map((m) => ({ ...m, t0: m.t0 + shift }))] };
}

// map a plan's points (landing point and targets) through f, keeping its timing and arcs
export function mapPlan(plan, f) {
  return { ...plan, start: f(plan.start[0], plan.start[1]), moves: plan.moves.map((m) => ({ ...m, to: f(m.to[0], m.to[1]) })) };
}
