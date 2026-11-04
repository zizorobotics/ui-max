// The lace laid on the copier glass, as a heightfield: rgb = thread (0 bare .. 1 a full thread, also its height),
// alpha = an open hole (eyelets, where the shadow behind shows through). Three pieces of lace: the hat's veil
// (fine net, embroidered scrolls, eyelets and leaf sprigs in rows round the crown), a Chantilly shawl (honeycomb
// net, flowers in dense toile outlined by a heavy cordonnet, a scalloped edge with an eyelash fringe) and an
// embroidered strip on the right. (PI comes from <math>.)

// distance (px) from p to the nearest thread of a honeycomb net with cells `cell` px across
fn hexNet(p: vec2f, cell: f32) -> f32 {
  let q = p / cell;
  let r = vec2f(1.0, 1.7320508);
  let h = r * 0.5;
  let a = q - r * floor(q / r) - h;
  let b = (q - h) - r * floor((q - h) / r) - h;
  let g = select(b, a, dot(a, a) < dot(b, b));
  let ap = abs(g);
  let d = max(ap.x * 0.5 + ap.y * 0.8660254, ap.x);
  return (0.5 - d) * cell;
}
fn line(d: f32, w: f32) -> f32 { return 1.0 - smoothstep(w * 0.5 - 0.6, w * 0.5 + 0.6, d); }
fn sdSeg(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
fn rot(q: vec2f, a: f32) -> vec2f { return vec2f(cos(a) * q.x + sin(a) * q.y, -sin(a) * q.x + cos(a) * q.y); }

// an eyelet: an oval hole bound by a satin-stitched rim, bars across it; returns (thread, hole)
fn eyelet(q: vec2f, r: vec2f, rim: f32) -> vec2f {
  let e = length(q / r);
  let dpx = (e - 1.0) * min(r.x, r.y);
  var th = line(abs(dpx), rim);
  let hole = 1.0 - smoothstep(-rim * 0.5 - 0.7, -rim * 0.5 + 0.7, dpx);
  th = max(th, hole * line(abs(fract(q.y / 8.0) - 0.5) * 8.0, 1.6));
  return vec2f(th, hole);
}
// a C-scroll: one turn of a spiral, thick satin stitch, with a tail
fn scroll(q0: vec2f, R: f32, w: f32, flip: f32) -> f32 {
  let q = vec2f(q0.x * flip, q0.y);
  let t = (atan2(q.y, q.x) + PI) / (2.0 * PI);
  var c = line(abs(length(q) - R * (0.42 + 0.58 * t)), w);
  c = max(c, line(sdSeg(q, vec2f(R, 0.0), vec2f(R * 1.15, R * 1.7)), w * 0.8));
  return c;
}
// a leaf sprig: a curving stem with small looped leaves either side
fn sprig(q: vec2f, len: f32, w: f32) -> f32 {
  if (abs(q.y) > len * 0.5) { return 0.0; }
  let x = q.x - 5.0 * sin(q.y / len * 3.0);
  var c = line(abs(x), w);
  let k = floor(q.y / 11.0);
  let side = select(-1.0, 1.0, fract(k * 0.5) < 0.25);
  let d = rot(vec2f(x, q.y) - vec2f(side * 7.0, (k + 0.5) * 11.0), side * 0.7);
  c = max(c, line(abs(length(d / vec2f(6.5, 3.2)) - 1.0) * 3.2, w));
  return c;
}

// the veil: motifs in rows round the crown (polar cells about a centre above the sheet)
fn veil(p: vec2f) -> vec2f {
  let v = p - vec2f(620.0, -350.0);
  let r = length(v); let arc = r * atan2(v.x, v.y);
  var o = vec2f(0.0);
  // long curling vines run out from the crown across every row
  let vk = floor((arc + 45.0 * sin(r / 55.0)) / 75.0);
  let vd = abs(fract((arc + 45.0 * sin(r / 55.0)) / 75.0) - 0.5) * 75.0;
  o.x = max(o.x, line(vd, 2.6) * step(0.45, hash12(vec2f(vk, floor(r / 160.0)))));
  if (r > 935.0 && r < 1080.0) {
    let L = 130.0; let k = floor(arc / L); let q = vec2f(arc - (k + 0.5) * L, r - 1000.0); let h = hash12(vec2f(k, 1.0));
    o.x = max(o.x, scroll(q + vec2f(10.0 * (h - 0.5), 0.0), 31.0 + 9.0 * h, 7.5, select(-1.0, 1.0, h > 0.5)));
    o.x = max(o.x, sprig(vec2f(q.x - 50.0, q.y - 6.0), 76.0, 1.8));
    o.x = max(o.x, sprig(vec2f(q.x + 50.0, q.y + 10.0), 60.0, 1.8));
  } else if (r > 825.0 && r <= 935.0) {
    let L = 100.0; let k = floor(arc / L); let q = vec2f(arc - (k + 0.5) * L, r - 880.0);
    o = max(o, eyelet(q, vec2f(11.0, 33.0), 4.0));
    o.x = max(o.x, sprig(vec2f(q.x - 32.0, q.y), 96.0, 1.8));
    o.x = max(o.x, sprig(vec2f(q.x + 33.0, q.y + 6.0), 80.0, 1.8));
  } else if (r > 640.0 && r <= 825.0) {
    let L = 90.0; let k = floor(arc / L); let q = vec2f(arc - (k + 0.5) * L, r - 735.0); let h = hash12(vec2f(k, 3.0));
    o = max(o, eyelet(rot(q, 0.25 * sin(k)), vec2f(12.0, 36.0), 4.0));
    o.x = max(o.x, sprig(vec2f(q.x - 30.0, q.y), 150.0, 1.8));
    if (h > 0.5) { o.x = max(o.x, scroll(vec2f(q.x + 30.0, q.y - 55.0), 18.0, 5.5, 1.0)); }
  } else if (r > 380.0 && r <= 640.0) {
    let L = 62.0; let row = floor((r - 380.0) / 52.0); let off = 0.5 * step(0.25, fract(row * 0.5));
    let k = floor(arc / L - off);
    let q = vec2f(arc - (k + 0.5 + off) * L, r - 380.0 - (row + 0.5) * 52.0);
    o = max(o, eyelet(rot(q, 0.5 * select(-1.0, 1.0, fract(row * 0.5) < 0.25)), vec2f(7.0, 19.0), 3.0));
  }
  return o;
}

// signed distance to the Chantilly shawl's edge (negative inside) and arc length along it
fn shawlEdge(p: vec2f) -> vec2f {
  var pts = array<vec2f, 10>(vec2f(40.0, 700.0), vec2f(180.0, 760.0), vec2f(300.0, 905.0), vec2f(450.0, 960.0), vec2f(580.0, 1035.0),
    vec2f(690.0, 1150.0), vec2f(760.0, 1300.0), vec2f(850.0, 1480.0), vec2f(925.0, 1680.0), vec2f(975.0, 1900.0));
  var best = 1e9; var sgn = 1.0; var arc = 0.0; var acc = 0.0;
  for (var k = 0; k < 9; k++) {
    let a = pts[k]; let ab = pts[k + 1] - a; let len = length(ab);
    let t = clamp(dot(p - a, ab) / (len * len), 0.0, 1.0);
    let d = length(p - a - ab * t);
    if (d < best) { best = d; sgn = select(1.0, -1.0, ab.x * (p - a).y - ab.y * (p - a).x > 0.0); arc = acc + t * len; }
    acc += len;
  }
  return vec2f(best * sgn, arc);
}
// the right strip's edge (negative inside, to the right)
fn stripEdge(p: vec2f) -> f32 {
  var pts = array<vec2f, 7>(vec2f(1035.0, 590.0), vec2f(990.0, 760.0), vec2f(962.0, 1000.0), vec2f(966.0, 1250.0), vec2f(1000.0, 1450.0),
    vec2f(1060.0, 1600.0), vec2f(1175.0, 1690.0));
  var best = 1e9; var sgn = 1.0;
  for (var k = 0; k < 6; k++) {
    let a = pts[k]; let ab = pts[k + 1] - a;
    let t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
    let d = length(p - a - ab * t);
    if (d < best) { best = d; sgn = select(1.0, -1.0, ab.x * (p - a).y - ab.y * (p - a).x < 0.0); }
  }
  return best * sgn;
}

// Chantilly: honeycomb net, flowers of dense toile with a heavy cordonnet round each and lighter veins, open rings
fn chantilly(p: vec2f) -> vec2f {
  var th = line(hexNet(p, 7.5), 1.4) * 0.85;
  let w = vec2f(fbm2(p / 260.0 + 3.1, 3), fbm2(p / 260.0 + 7.7, 3));
  let n = fbm2(p / 150.0 + w * 0.9, 4);
  let inside = smoothstep(0.13, 0.16, n);
  let ang = 1.5 * fbm2(p / 300.0 + 11.0, 2) + 0.8;
  let hl = abs(fract(dot(p, vec2f(cos(ang), sin(ang))) / 3.2) - 0.5);
  th = mix(th, 0.82 + 0.18 * smoothstep(0.12, 0.28, hl), inside);
  th = max(th, 1.0 - smoothstep(0.004, 0.012, abs(n - 0.145)));
  th = max(th, (1.0 - smoothstep(0.003, 0.008, abs(n - 0.28))) * inside * 0.9);
  // flowers: five or six petals in dense toile, a heavy cordonnet round them, an open centre ringed with thread
  let fg = floor(p / 120.0); let fh = hash22(fg + 9.0);
  if (fh.x > 0.3) {
    let fc = (fg + 0.35 + 0.3 * hash22(fg + 2.0)) * 120.0; let fq = p - fc; let fr = length(fq);
    let R = 30.0 + 14.0 * fh.y; let petals = select(5.0, 6.0, fh.y > 0.5);
    let edge = R * (0.72 + 0.28 * cos(petals * atan2(fq.y, fq.x) + 6.0 * fh.x));
    let inF = 1.0 - smoothstep(-0.8, 0.8, fr - edge);
    th = mix(th, 0.82 + 0.18 * smoothstep(0.12, 0.28, hl), inF);
    th = max(th, line(abs(fr - edge), 4.0));
    th = select(th, line(hexNet(p, 7.5), 1.4) * 0.85, fr < R * 0.18);
    th = max(th, line(abs(fr - R * 0.25), 3.5));
  }
  let g = floor(p / 85.0); let c = (g + 0.2 + 0.6 * hash22(g)) * 85.0; let dr = length(p - c);
  if (hash12(g + 3.0) > 0.85) {
    th = select(th, line(hexNet(p, 7.5), 1.4) * 0.85, dr < 10.0);
    th = max(th, line(abs(dr - 13.0), 5.5));
  }
  return vec2f(th, 0.0);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.uv * vec2f(1200.0, 1941.0);
  if (p.x < 54.0 || p.x > 1165.0 || p.y < 50.0 || p.y > 1884.0) { return vec4f(0.0); }
  var o = vec2f(0.0);
  // the veil, above the brim's edge: a fine faint net under its embroidery, a bound edge
  let edge = 770.0 - 0.0005 * (p.x - 560.0) * (p.x - 560.0);
  if (p.y < edge) {
    o = veil(p);
    o.x = max(o.x, line(hexNet(p, 4.5), 0.9) * 0.3);
    o.x = max(o.x, line(abs(p.y - edge + 4.0), 6.0));
  }
  // the shawl: scalloped edge, a heavy thread along it, an eyelash fringe standing off it
  let se0 = shawlEdge(p);
  let se = se0.x - 18.0 * abs(sin(PI * se0.y / 70.0));
  if (se < 0.0) { o = max(o, chantilly(p)); }
  o.x = max(o.x, line(abs(se + 2.0), 4.0));
  let fk = floor(se0.y / 6.0); let fl = 10.0 + 22.0 * hash12(vec2f(fk, 7.0));
  o.x = max(o.x, line(abs(fract(se0.y / 6.0) - 0.5) * 6.0, 1.5) * step(0.0, se) * (1.0 - smoothstep(fl - 3.0, fl, se)));
  // the embroidered strip on the right: net, eyelets in a column, sprigs and scrolls beside them
  let sd = stripEdge(p);
  if (sd < 0.0) {
    var s = vec2f(line(hexNet(p, 5.0), 1.3) * 0.75, 0.0);
    s.x = max(s.x, sprig(vec2f(p.x - 1150.0, p.y - floor(p.y / 120.0) * 120.0 - 60.0), 100.0, 1.7));
    let k = floor(p.y / 120.0); let q = vec2f(p.x - 1085.0, p.y - (k + 0.5) * 120.0);
    s = max(s, eyelet(q, vec2f(10.0, 30.0), 3.6));
    s.x = max(s.x, sprig(vec2f(p.x - 1025.0, q.y), 100.0, 1.7));
    s.x = max(s.x, scroll(vec2f(p.x - 1135.0, q.y + 30.0), 20.0, 5.5, select(-1.0, 1.0, fract(k * 0.5) < 0.25)));
    s.x = max(s.x, line(abs(sd + 3.0), 5.0));
    o = max(o, s);
  }
  return vec4f(vec3f(clamp(o.x, 0.0, 1.0)), clamp(o.y, 0.0, 1.0));
}
