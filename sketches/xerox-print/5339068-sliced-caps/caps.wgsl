// Stand-in bottle caps on a lattice, the sheet cut into vertical strips and each strip slid: the grey "photo" that
// copyGeneration prints in toner on green paper. Geometry measured on arena-5339068 (measure/strips.py, discs.py):
// cuts and slides per strip, six cap columns, rows every U.pitch px from U.row0, cap radius U.radius. The caps are
// drawn, never copied (products): a heavy crimped rim (a chain of U.beads knobs with light folds), an inner rim line,
// embossed ridges, a centre ring, marks in a ring where the lettering sits, a metal mottle on the face.

fn cap_ink(l: vec2f, R: f32, h: vec4f) -> f32 {
  let rot = h.x * 6.2831853;
  let wob = 1.0 + U.wobble * snoise2(l / (R * 0.35) + h.yz * 17.0);
  let r = length(l) / wob;
  let a = atan2(l.y, l.x) + rot;
  let rough = snoise2(l / (R * 0.05) + h.zw * 9.0);
  // the crimped rim: a heavy band whose outer edge bulges in knobs and whose folds show as light ovals
  let n = U.beads + floor(h.w * 4.0);
  let t = a * n / 6.2831853;
  let ft = fract(t) - 0.5;
  let knob = 1.0 - 4.0 * ft * ft;                                   // 1 at a knob's middle, 0 between knobs
  let outer = R * (0.93 + 0.07 * knob) + R * 0.02 * rough;
  let band = step(R * U.innerR, r) * (1.0 - smoothstep(outer - 1.0, outer + 1.0, r));
  let fold = vec2f(ft / U.holeW, (r - R * 0.875) / (R * U.holeH));
  let hole = (1.0 - smoothstep(0.7, 1.0, length(fold) + 0.35 * rough)) * step(0.1, hash12(vec2f(floor(t), h.y * 13.0)));
  var ink = band * (1.0 - hole * U.folds);
  // the inner rim line
  ink = max(ink, 1.0 - smoothstep(R * U.line * 0.6, R * U.line * 1.2, abs(r - R * (U.innerR - 0.03)) + R * 0.01 * rough));
  // embossed ridges: wedges from the centre ring out, wider outward
  let m = U.ridges + floor(h.y * 8.0);
  let sa = a * m / 6.2831853;
  let sd = abs(fract(sa) - 0.5) * 6.2831853 / m * r;
  let wr = R * U.line * (0.5 + 1.2 * saturate((r - R * 0.3) / (R * 0.4)));
  let ridge = (1.0 - smoothstep(wr * 0.7, wr, sd + R * 0.012 * rough)) * step(R * 0.3, r) * step(r, R * 0.66) * step(0.3, h.z);
  ink = max(ink, ridge * 0.9);
  // the centre ring, sometimes with a bar or a blob inside
  let ring = 1.0 - smoothstep(R * U.ringW * 0.6, R * U.ringW, abs(r - R * 0.19) + R * 0.01 * rough);
  let bar = (1.0 - smoothstep(R * 0.025, R * 0.04, abs(dot(l, vec2f(cos(rot), sin(rot)))))) * step(r, R * 0.14) * step(0.6, h.x);
  ink = max(ink, max(ring * step(0.25, h.w), bar));
  // marks where the lettering sits: short dashes and blobs in a ring (no letters: a stand-in for embossed words)
  let mk = a * 18.0 / 6.2831853;
  let mc = vec2f((fract(mk) - 0.5) * 6.2831853 / 18.0 * r, r - R * 0.58);
  let mark = (1.0 - smoothstep(0.8, 1.0, length(mc / vec2f(R * 0.03, R * 0.06)) + 0.3 * rough)) * step(U.marks, hash12(vec2f(floor(mk), h.z * 29.0))) * step(h.z, 0.85);
  ink = max(ink, mark);
  // the face: a metal mottle the copy turns to specks
  let face = U.face * saturate(0.5 + 0.8 * snoise2(l / (R * U.mottle) + h.xy * 23.0)) * step(r, R * U.innerR);
  ink = max(ink, face);
  return ink * step(r, R * 1.08);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  var cuts = array<f32, 18>(36.0, 115.0, 210.0, 228.0, 255.0, 282.0, 311.0, 351.0, 405.0, 569.0, 605.0, 750.0, 807.0, 845.0, 939.0, 975.0, 1045.0, 1152.0);
  var slides = array<f32, 19>(22.0, 8.0, 26.0, -129.0, -102.0, 67.0, 129.0, -121.0, -20.0, -6.0, 80.0, -83.0, -35.0, -41.0, -20.0, -31.0, -31.0, -25.0, -11.0);
  var cols = array<f32, 8>(-95.0, 100.0, 305.0, 495.0, 685.0, 845.0, 1045.0, 1240.0);
  var k = 0;
  var seam = 1e9;
  for (var s = 0; s < 18; s++) {
    if (p.x >= cuts[s]) { k = s + 1; }
    seam = min(seam, abs(p.x - cuts[s]));
  }
  let q = vec2f(p.x, p.y - slides[k] * U.slide);
  let j = round((q.y - U.row0) / U.pitch);
  var ink = 0.0;
  for (var c = 0; c < 24; c++) {
    let ci = c % 8;
    let rj = j + f32(c / 8) - 1.0;
    let id = vec2f(f32(ci), rj);
    let h = vec4f(hash12(id + U.seedf), hash12(id * 1.7 + 3.1 + U.seedf), hash12(id * 2.3 + 7.7 + U.seedf), hash12(id * 3.1 + 1.3 + U.seedf));
    let ctr = vec2f(cols[ci], U.row0 + rj * U.pitch) + (hash22(id + 5.0 + U.seedf) - 0.5) * U.jitter;
    let l = q - ctr;
    if (dot(l, l) < U.radius * U.radius * 1.3) {
      ink = max(ink, cap_ink(l, U.radius * (0.96 + 0.08 * h.x), h));
    }
  }
  // the cut edges: the copier sees each strip's edge as a broken grey line
  let edge = (1.0 - smoothstep(0.5, 1.6, seam)) * U.seam * step(0.2, snoise2(vec2f(p.x * 0.05, p.y * 0.02)) * 0.5 + 0.5);
  ink = max(ink, edge);
  return vec4f(vec3f(1.0 - ink), 1.0);
}
