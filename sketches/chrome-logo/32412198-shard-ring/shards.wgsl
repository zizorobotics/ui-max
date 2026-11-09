// The UNDERGROUND LABEL emblem (arena-32412198) at art resolution (640 x 480 art px in the frame's top-left; pixelScale
// shows it at 2x). One crystal is made once and stamped seven times round a centre, the way the artist drew one shard and
// rotated copies: so its light turns with it (each copy is lit on its counter-clockwise side, as in the original), while
// the drop shadow falls the same way for all (a fixed offset on the ground). The crystal is a height field over its kite
// silhouette: a ridge down the axis, a girdle near the tip, convex facets that turn away at the rim; a lamp in the
// crystal's own frame lights it, and the tone picks a place on the crystal's violet range. rampDither then lays the
// range down in pixels (checkers between neighbours), so the shading stays the engine's and the dither the Amiga's.

fn rgb8(c: vec3f) -> vec3f { return srgb_to_linear(c / 255.0); }
fn lab_mix(a: vec3f, b: vec3f, t: f32) -> vec3f { return oklab_to_rgb(mix(rgb_to_oklab(a), rgb_to_oklab(b), t)); }

// the crystal's range, dark to light (the picture's own violets)
fn crystal(t_in: f32) -> vec3f {
  var R = array<vec3f, 11>(rgb8(vec3f(19.0, 23.0, 39.0)), rgb8(vec3f(27.0, 27.0, 39.0)), rgb8(vec3f(31.0, 35.0, 55.0)),
    rgb8(vec3f(39.0, 39.0, 55.0)), rgb8(vec3f(43.0, 47.0, 63.0)), rgb8(vec3f(47.0, 51.0, 79.0)), rgb8(vec3f(55.0, 59.0, 87.0)),
    rgb8(vec3f(63.0, 67.0, 103.0)), rgb8(vec3f(75.0, 79.0, 123.0)), rgb8(vec3f(95.0, 95.0, 155.0)), rgb8(vec3f(107.0, 107.0, 167.0)));
  let s = clamp(t_in, 0.0, 1.0) * 10.0;
  let k = min(u32(floor(s)), 9u);
  return lab_mix(R[k], R[k + 1u], s - f32(k));
}

fn pick4(v: vec4f, k: u32) -> f32 { return select(select(select(v.x, v.y, k == 1u), v.z, k == 2u), v.w, k == 3u); }
fn ang(k: u32) -> f32 { return select(pick4(U.angA, k), pick4(U.angB, k - 4u), k >= 4u); }
fn rtip(k: u32) -> f32 { return select(pick4(U.rtA, k), pick4(U.rtB, k - 4u), k >= 4u); }
fn rin(k: u32) -> f32 { return select(pick4(U.riA, k), pick4(U.riB, k - 4u), k >= 4u); }

// p in art px → (a: along the shard's outward axis from the centre, b: across, + on its counter-clockwise side)
fn local(p: vec2f, k: u32) -> vec2f {
  let th = radians(ang(k));
  let dir = vec2f(cos(th), -sin(th));
  let perp = vec2f(-sin(th), -cos(th));
  let q = p - U.centre;
  return vec2f(dot(q, dir), dot(q, perp));
}

// the half-width of shard k at a (0 outside its length)
fn halfw(a: f32, k: u32) -> f32 {
  let rt = rtip(k); let ri = rin(k); let rg = rt - U.girdle;
  if (a >= rt || a <= ri) { return 0.0; }
  if (a >= rg) { return U.wg * (rt - a) / U.girdle; }
  return U.wi + (U.wg - U.wi) * (a - ri) / (rg - ri);
}

// the silhouette's signed distance (art px, + outside): a pentagon tip, girdle, inner end
fn sd_shard(l: vec2f, k: u32) -> f32 {
  let rt = rtip(k); let ri = rin(k); let rg = rt - U.girdle;
  var v = array<vec2f, 5>(vec2f(rt, 0.0), vec2f(rg, U.wg), vec2f(ri, U.wi), vec2f(ri, -U.wi), vec2f(rg, -U.wg));
  var d = dot(l - v[0], l - v[0]);
  var s = 1.0;
  var j = 4u;
  for (var i = 0u; i < 5u; i++) {
    let e = v[j] - v[i]; let w = l - v[i];
    let b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    let c0 = (l.y >= v[i].y);
    let c1 = (l.y < v[j].y);
    let c2 = ((e.x * w.y) > (e.y * w.x));
    let c = vec3<bool>(c0, c1, c2);
    if (all(c) || all(!c)) { s = -s; }
    j = i;
  }
  return s * sqrt(d);
}

// the crystal's height: thickness follows the width, a ridge on the axis, facets bowed by prof (1 flat, < 1 convex)
fn height(a: f32, b: f32, k: u32) -> f32 {
  let w = halfw(a, k);
  if (w <= 0.0) { return 0.0; }
  let s = clamp(abs(b) / w, 0.0, 1.0);
  return U.thick * w * pow(1.0 - s, U.prof);
}

@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;                                   // art px (the top-left quadrant is the picture)
  let ground = rgb8(vec3f(31.0, 31.0, 47.0));
  let shade = rgb8(vec3f(19.0, 23.0, 39.0));
  // the drop shadows: every silhouette moved by one offset, its edge softened by the lamp's size
  var sh = 0.0;
  for (var k = 0u; k < 7u; k++) {
    let d = sd_shard(local(p - U.shadowOff, k), k);
    sh = max(sh, 1.0 - smoothstep(-U.soft, U.soft, d));
  }
  var c = lab_mix(ground, shade, sh);
  // the crystals
  for (var k = 0u; k < 7u; k++) {
    let l = local(p, k);
    if (sd_shard(l, k) > 0.0) { continue; }
    let e = 0.35;
    let hx = (height(l.x + e, l.y, k) - height(l.x - e, l.y, k)) / (2.0 * e);
    let hy = (height(l.x, l.y + e, k) - height(l.x, l.y - e, k)) / (2.0 * e);
    let n = normalize(vec3f(-hx, -hy, 1.0));
    // a distant light in the crystal's own frame (outward, counter-clockwise, towards us), and the shards' crowding near
    // the centre taking light away (ao at the inner end, none from the girdle out)
    let rg = rtip(k) - U.girdle;
    let occ = mix(U.ao, 1.0, smoothstep(rin(k), rg, l.x));
    let tone = (U.amb + U.kd * max(dot(n, normalize(U.light)), 0.0)) * occ;
    c = crystal(pow(clamp(tone, 0.0, 1.0), U.gamma));
  }
  return vec4f(c, 1.0);
}
