// The pole on the page, turned LIVE. Not a film.
//
// The pole is a modelled thing, path traced (../sketch.js). It is round, and its lamps do not move: as it turns, the
// light on every point of the picture stays exactly as it is, and only the enamel under it changes. So the path
// tracer renders the LIGHT once (../bake.mjs): the pole wearing one enamel all over, three times (black, gold, ivory),
// its cut-out, the shadow it throws. This script puts the paint under that light itself, every frame: where the
// camera's ray through a pixel meets the drum, and which enamel the helix and the stitches put there at this turn
// (the model's own arithmetic, ../model.js bandAt), picks which of the three renders shows. A frame made this way is
// the path-traced frame (../measure/rebuild.py: under half a step of the screen's 255 on the drum).
// What that buys: any turn, any speed, either way, at the screen's own rate; motion blur as long as the turn really
// is; no film to decode, stall, loop or be refused; and a lighting change is a bake of minutes.
//
//   intro     once per visit (or ?intro=1): the page's own clock drives it (timeline.js: the pole's place, the
//             camera's zoom, the turn), so the pole, its blur and the text's matte cannot drift apart. Any tap, key
//             or scroll skips it.
//   the matte the page is cut by a hard edge at the pole's axis (--rx). The pole is solid and in front, so the letters
//             end exactly at its outline: masked, never faded.
//   idle      the pole turns at its own speed, faster while an area is hovered. It can be taken hold of and spun: it
//             follows the hand, keeps the speed it is let go with, and settles back to its own.
//   control   window.pole: rate (its own speed, radians a second; negative turns it the other way), spin(v) (give it
//             a speed now), hold(degrees) / free() (stand it at a turn, for scrubbing it from anything), state().
//   keeping up  if the page cannot keep its frames, the canvas is drawn with fewer pixels (the light is smooth and the
//             paint's edges are worked out, so it costs little sharpness); if that does not help, it is put back.
//   no WebGL 2  a still picture of the pole at rest.
// Query flags for looking at it: ?intro=1|0, ?t=<seconds> (hold the intro at a moment), ?size=<height> (which bake).
// window.pole.renderAt(t) shows the intro at t seconds (t < 0: at rest, −t seconds on) and resolves once it is drawn.

import { INTRO, INTRO_END, filmLayout, filmPose, turnAt, turnRate } from './timeline.js';

const ASSETS = 'assets/';
const root = document.documentElement;
const canvas = document.getElementById('pole');
const qs = new URLSearchParams(location.search);
const store = (kind, key, value) => { try { if (value === undefined) return window[kind].getItem(key); window[kind].setItem(key, value); } catch { /* private mode */ } return null; };
const wantIntro = qs.get('intro') === '1' || (qs.get('intro') !== '0' && !store('sessionStorage', 'yc-intro'));
const frozen = qs.has('t') ? +qs.get('t') : null;
const hexRgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);
const TAU = 2 * Math.PI;

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform sampler2D uBlack, uGold, uIvory, uMask;       // the whole pole: wearing each enamel all over (light); its mask
uniform sampler2D uBlackC, uGoldC, uIvoryC, uMaskC;   // the same for the close-up
uniform vec2 uRes;            // the canvas: the frame, device pixels
uniform float uShift;         // the frame lies this far right of the canvas, in its pixels (under one: the canvas sits on whole pixels)
uniform float uZoom;          // the camera's zoom now
uniform float uClose;         // the close-up's zoom when its passes are in use, else 0
uniform float uTurn;          // the pole's turn now, radians
uniform float uSpan;          // how far it turns while the shutter is open, radians
uniform int uLooks;           // how many moments of the shutter the stitches are looked at (1 at rest)
uniform float uScatter;       // 1: those moments are shifted from pixel to pixel (a fast turn: streaks, not copies)
uniform vec3 uWall;           // the wall as the page wears it
uniform vec2 uCam;            // the eye's distance from the axis; the tangent of half its field
uniform float uAspect;        // the frame's width over its height
uniform vec4 uHelix;          // the drum's radius; the helix's starts; its period along the axis; gold's share of a period
uniform vec4 uStitch;         // the pinstripe: its start in a period, its width; stitches to a turn; a stitch's share of its pitch
uniform float uLean;          // its upper edge is set this far round from its lower (a stitch is cut square)
uniform vec3 uShares;         // black, gold, ivory: their shares of the drum's surface
uniform float uSeed;          // a new number every frame
const float TAU = 6.283185307179586;

// of the stretch [x − w/2, x + w/2], the share that lies in [0, len) of every whole number: a band that repeats,
// seen through a window. Exact at any width (a pixel at the drum's edge spans many bands: it gets their mean).
float band(float x, float w, float len) {
  w = max(w, 1e-5);
  float a = x - 0.5 * w, b = x + 0.5 * w;
  return clamp(((floor(b) * len + min(fract(b), len)) - (floor(a) * len + min(fract(a), len))) / w, 0.0, 1.0);
}
// The same band seen through TWO windows one after the other (wa, wb). A pixel is a square: an edge that crosses it
// on a slant passes through its width and through its height, and the share it covers is then not a straight ramp
// but a ramp with rounded ends. One window (above) makes every slanted edge softer than the path tracer's; this is
// exact. It is the band summed twice (hsum: that sum less its trends, which cancel, so no precision is lost to them).
float hsum(float f, float len) {
  float g = 0.5 * len * (1.0 - len);
  return (f < len ? 0.5 * (1.0 - len) * f * f : 0.5 * (1.0 - len) * len * len + len * ((f - len) - 0.5 * (f * f - len * len))) - g * f;
}
float band2(float x, float wa, float wb, float len) {
  float hi = max(wa, wb), lo = min(wa, wb);
  if (lo < 0.06 * hi || lo < 1e-5) return band(x, hi, len);            // one window is a sliver of the other
  float p = 0.5 * (wa + wb), q = 0.5 * (wb - wa), f = fract(x);
  if (p < 0.5) {                                                       // wholly inside the band, or wholly outside
    if (f > p && f < len - p) return 1.0;
    if (f > len + p && f < 1.0 - p) return 0.0;
  }
  float d = hsum(fract(x + p), len) - hsum(fract(x + q), len) - hsum(fract(x - q), len) + hsum(fract(x - p), len);
  return clamp(len + d / (wa * wb), 0.0, 1.0);
}
// …and through a pixel (its width and height, w) and the shutter (wt) at once: three windows. The two narrowest are
// taken as one (as wide as the two together spread a thing), the widest keeps its own.
float seen(float x, vec2 w, float wt, float len) {
  vec3 v = abs(vec3(w, wt));
  float hi = max(v.x, max(v.y, v.z));
  return band2(x, hi, sqrt(max(dot(v, v) - hi * hi, 0.0)), len);
}
// where the camera's ray through q (the whole frame, 0…1, y down) meets the drum: its angle round the axis as the
// world sees it, and its height. A ray that passes beside the drum: where it comes nearest (the paint at the outline).
vec2 drumAt(vec2 q) {
  vec2 d = vec2((q.x * 2.0 - 1.0) * uCam.y * uAspect, (1.0 - q.y * 2.0) * uCam.y);    // the ray (d.x, d.y, −1) from (0, 0, D)
  float A = d.x * d.x + 1.0, D = uCam.x, R = uHelix.x;
  float t = (D - sqrt(max(D * D - A * (D * D - R * R), 0.0))) / A;
  return vec2(atan(d.x * t, D - t), d.y * t);
}
// a light pass as it is stored (finish.js encode; the texture is sRGB, so sampling has undone that curve already)
vec3 light(vec3 u) { u = min(u, vec3(0.985)); return u / (vec3(1.0) - u); }
// the finish (finish.js gloss_tone): a straight line to 0.72 of luminance, a soft shoulder above, the excess towards white
vec3 tone(vec3 c) {
  c = max(c, vec3(0.0));
  float Y = dot(c, vec3(0.2126, 0.7152, 0.0722)), Yt = Y;
  if (Y > 0.72) Yt = 0.72 + 0.28 * (1.0 - exp(-(Y - 0.72) / 0.28));
  c *= Yt / max(Y, 1e-6);
  float m = max(c.r, max(c.g, c.b));
  if (m > 1.0) c = vec3(Yt) + (c - vec3(Yt)) * ((1.0 - Yt) / max(m - Yt, 1e-6));
  return clamp(c, 0.0, 1.0);
}
vec3 toScreen(vec3 x) { return mix(x * 12.92, 1.055 * pow(max(x, vec3(1e-9)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), x)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  vec2 uv = vec2(gl_FragCoord.x - uShift, uRes.y - gl_FragCoord.y) / uRes;   // the frame as it is shown
  vec2 q = 0.5 + (uv - 0.5) / uZoom;                                   // the same point in the whole frame
  // the close-up covers the middle of the frame; where it does (and is in use) it is what shows, with a short blend
  // at its border so the hand-over cannot be seen while the camera pulls back
  vec2 qc = 0.5 + (q - 0.5) * uClose;
  float wc = uClose > 0.0 ? clamp((0.5 - max(abs(qc.x - 0.5), abs(qc.y - 0.5))) / 0.02, 0.0, 1.0) : 0.0;
  vec3 mk = texture(uMask, q).rgb;                                     // the cut-out, the paint's zone, the shadow
  if (wc > 0.0) mk.rg = mix(mk.rg, texture(uMaskC, qc).rg, wc);
  if (mk.r <= 0.004) { o = vec4(0.0, 0.0, 0.0, mk.b); return; }        // the wall: only the pole's shadow, as a darkening

  // the paint under this pixel: the helix's band coordinate and the angle, at this pixel and its two neighbours
  // (how much of each the pixel spans), then the turn
  vec2 px = 1.0 / (uRes * uZoom);
  vec2 h0 = drumAt(q), hx = drumAt(q + vec2(px.x, 0.0)), hy = drumAt(q + vec2(0.0, px.y));
  float kS = uHelix.y / TAU;                                           // a radian round the drum is this much of a band
  float s0 = kS * h0.x + h0.y / uHelix.z;
  vec2 ws = vec2(kS * (hx.x - h0.x) + (hx.y - h0.y) / uHelix.z, kS * (hy.x - h0.x) + (hy.y - h0.y) / uHelix.z);   // the band coordinate across one pixel, along and down
  float kD = uStitch.z / TAU;                                          // a radian round the drum is this many stitches
  // the stitch coordinate across one pixel: the angle, less the lean of the cut as the pixel crosses the pinstripe
  vec2 wd = kD * (vec2(hx.x - h0.x, hy.x - h0.x) - (uLean / uStitch.y) * ws);
  float span = abs(uSpan);
  // gold: one band, seen through the pixel and through the shutter at once
  float gold = seen(s0 - kS * uTurn, ws, span * kS, uHelix.w);
  // the stitches: the pinstripe's band AND a dash (the two cross square, so the pixel's share of both is the product
  // of its shares of each). While the shutter is open the pixel travels across both at once, so the shutter is
  // looked at in slices no longer than a pixel's travel (uLooks of them), each standing for its own slice; when the
  // turn is too fast for that many, the moments are shifted from pixel to pixel: streaks, not copies.
  float n = float(uLooks), jit = uScatter > 0.5 ? ign(gl_FragCoord.xy + uSeed) : 0.5, ivory = 0.0;
  for (int i = 0; i < uLooks; i++) {
    float th = uTurn + uSpan * ((float(i) + jit) / n - 0.5);
    float s = s0 - kS * th;
    float across = clamp((fract(s) - uStitch.x) / uStitch.y, 0.0, 1.0);
    float line = seen(s - uStitch.x, ws, span * kS / n, uStitch.y);   // off the pinstripe (nearly every pixel): no dash to work out
    if (line > 0.0) ivory += line * seen((h0.x - th - across * uLean) * kD, wd, span * kD / n, uStitch.w);
  }
  ivory /= n;
  vec3 w = mk.g > 0.5 ? vec3(max(1.0 - gold - ivory, 0.0), gold, ivory) : uShares;   // a cap only mirrors the drum: its enamels' shares

  // the light under that paint
  vec3 lb, lg, li;
  if (wc >= 1.0) { lb = light(texture(uBlackC, qc).rgb); lg = light(texture(uGoldC, qc).rgb); li = light(texture(uIvoryC, qc).rgb); }
  else {
    lb = light(texture(uBlack, q).rgb); lg = light(texture(uGold, q).rgb); li = light(texture(uIvory, q).rgb);
    if (wc > 0.0) { lb = mix(lb, light(texture(uBlackC, qc).rgb), wc); lg = mix(lg, light(texture(uGoldC, qc).rgb), wc); li = mix(li, light(texture(uIvoryC, qc).rgb), wc); }
  }
  vec3 c = toScreen(tone(w.x * lb + w.y * lg + w.z * li));
  // the engine's triangular dither: 8-bit gradients without bands; exact black and white stay exact
  float dn = ign(gl_FragCoord.xy + uSeed * 7.0) + ign(gl_FragCoord.xy * 1.7 + 3.0 + uSeed * 11.0) - 1.0;
  c += dn / 255.0 * step(vec3(0.5 / 255.0), c) * step(c, vec3(1.0 - 0.5 / 255.0));
  // the pole, less the share of wall an edge pixel holds (the page under it is that wall)
  o = vec4(max(c - (1.0 - mk.r) * uWall, vec3(0.0)), mk.r);
}`;

const F = await fetch(`${ASSETS}pole.json`).then((r) => r.json());
root.style.setProperty('--page', F.wall);
document.querySelector('meta[name=theme-color]')?.setAttribute('content', F.wall);

let L = filmLayout(root.clientWidth || 1, root.clientHeight || 1, F);
const applyLayout = () => { root.style.setProperty('--col', `${L.col}px`); };
applyLayout();

// Which bake: the smallest that is not much smaller than the pole will be shown. A phone takes the 1080 one: the light
// is smooth and the paint's edges are worked out on the phone at its own sharpness, so the passes can be small there.
const dprOf = () => Math.min(window.devicePixelRatio || 1, 3);
const SIZES = Object.values(F.sizes).sort((a, b) => a.height - b.height);
function pickSize() {
  if (qs.get('size') && F.sizes[qs.get('size')]) return F.sizes[qs.get('size')];
  let all = SIZES;
  const phone = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 600;
  if (phone && all.some((s) => s.height <= 1080)) all = all.filter((s) => s.height <= 1080);
  const need = (root.clientHeight || 800) * dprOf();
  return all.find((s) => s.height >= 0.9 * need) ?? all[all.length - 1];
}
const S = pickSize();

function stillOnly(reason) {
  // the pole at rest, as a picture (no WebGL 2, or its passes would not load): the smallest one, for such a browser
  const img = new Image();
  img.src = `${ASSETS}${SIZES[0].still}`; img.alt = ''; img.className = 'pole-still';
  const place = () => { L = filmLayout(root.clientWidth, root.clientHeight, F); applyLayout(); img.style.cssText = `left:${L.xRight - L.frameW / 2}px;width:${L.frameW}px;height:${L.size}px`; };
  place(); window.addEventListener('resize', place);
  document.body.append(img);
  root.classList.add('no-gl', 'revealed'); root.classList.remove('intro');
  window.pole = { still: reason, ready: Promise.resolve(), state: () => ({ mode: 'still', reason }) };
}

const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
if (!gl) stillOnly('no WebGL 2'); else start();

function start() {
  // --- the passes ---
  // (a picture that fails to arrive is asked for twice more before the pole is given up for a still: one dropped
  // request on a poor line should not cost the visit its pole)
  const picture = (file, more = 2) => {
    const im = new Image(); im.decoding = 'async'; im.src = `${ASSETS}${file}`;
    return im.decode().then(() => im, (e) => (more > 0 ? new Promise((r) => setTimeout(r, 500)).then(() => picture(file, more - 1)) : Promise.reject(e)));
  };
  const PASSES = ['black', 'gold', 'ivory', 'mask'];
  const whole = Promise.all(PASSES.map((k) => picture(S[k])));
  const close = S.close ? Promise.all(PASSES.map((k) => picture(S.close[k]))).catch(() => null) : Promise.resolve(null);
  let pics = { whole: null, close: null }, tex = { whole: null, close: null };

  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('pole shader: ' + gl.getShaderInfoLog(s)); return s; };
  let prog, U;
  function setup() {
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('pole program: ' + gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    const names = ['uBlack', 'uGold', 'uIvory', 'uMask', 'uBlackC', 'uGoldC', 'uIvoryC', 'uMaskC', 'uRes', 'uShift', 'uZoom', 'uClose', 'uTurn', 'uSpan', 'uLooks', 'uScatter', 'uWall', 'uCam', 'uAspect', 'uHelix', 'uStitch', 'uLean', 'uShares', 'uSeed'];
    U = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));
    names.slice(0, 8).forEach((n, i) => gl.uniform1i(U[n], i));
    // what never changes: the camera, the model's paint, the wall
    const P = F.live.pole, C = F.live.camera, wall = hexRgb(F.wall);
    gl.uniform2f(U.uCam, C.distance, C.tan); gl.uniform1f(U.uAspect, F.aspect);
    gl.uniform4f(U.uHelix, P.radius, P.starts, P.period, P.gold);
    gl.uniform4f(U.uStitch, P.line[0], P.line[1], P.stitches, P.stitch);
    gl.uniform1f(U.uLean, P.lean);
    gl.uniform3f(U.uShares, ...F.live.shares); gl.uniform3f(U.uWall, ...wall);
    tex = { whole: null, close: null };
    if (pics.whole) tex.whole = upload(pics.whole, 0);
    if (pics.close && wantClose) tex.close = upload(pics.close, 4);
  }
  // a set of four pictures into four textures from unit `first`: the light passes as sRGB (the card undoes that curve
  // and blends in light), the mask as plain numbers; all with their smaller copies, for a canvas smaller than the bake
  function upload(set, first) {
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return set.map((im, i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + first + i); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, i < 3 ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    });
  }
  const drop = (which) => { if (tex[which]) { tex[which].forEach((t) => gl.deleteTexture(t)); tex[which] = null; } };
  let wantClose = wantIntro || frozen !== null;   // the close-up's textures are held only while an intro may show them

  // --- the canvas: the frame, and nothing else ---
  // It sits on whole pixels of the screen and is as many of its own pixels as it covers there, so the browser lays it
  // down as it is, unblurred. What is left of a place between two pixels is given to the picture itself (uShift),
  // which is worked out wherever it is asked for: the pole glides, the canvas steps. At rest it stands on a whole pixel.
  let dpr = 1, quality = 1;                 // quality: the canvas's own pixels per screen pixel, as a share (keeping up)
  const snap = (v) => Math.round(v * dpr) / dpr;
  let laid = null;                          // the size and screen the layout was made for
  function resize() {
    const w = root.clientWidth, h = root.clientHeight, d = dprOf();
    const fresh = !laid || laid.w !== w || laid.h !== h || laid.d !== d;
    if (fresh) {
      dpr = d; laid = { w, h, d };
      L = filmLayout(w, h, F);
      L.xRight = snap(L.xRight - L.frameW / 2) + L.frameW / 2;        // the dock, on a whole pixel
      applyLayout();
    }
    const cw = Math.max(1, Math.round(L.frameW * dpr * quality)), ch = Math.max(1, Math.round(L.size * dpr * quality));
    if (!fresh && cw === canvas.width && ch === canvas.height) return false;
    canvas.width = cw; canvas.height = ch;
    canvas.style.width = `${cw / (dpr * quality)}px`; canvas.style.height = `${ch / (dpr * quality)}px`;
    placeGrab();
    return true;
  }

  // the matte: the page shows to the left of px (CSS px from its left edge); Infinity: all of it. A sheet of the
  // page's colour lies over the rest (style.css #matte), moved here; nothing of the page itself is touched.
  const matte = document.getElementById('matte');
  let shownReveal = null;
  function reveal(px) {
    if (px === shownReveal) return;
    shownReveal = px;
    if (px === Infinity) { root.classList.add('revealed'); root.classList.remove('intro'); return; }
    if (matte) matte.style.transform = `translate3d(${px.toFixed(2)}px,0,0)`;
    root.classList.add('intro'); root.classList.remove('revealed');
  }

  // --- what is on the canvas ---
  let mode = 'loading';                     // loading → intro → idle; 'manual' for renderAt
  let x = 0, zoom = 1, turn = 0, rate = INTRO.spinIdle, span = 0, looks = 1;   // the pole now: its axis on the page (CSS px), the camera's zoom, its turn (rad), its speed (rad/s)
  let raf = 0, last = 0, seed = 0, shownX = null;
  const SHUTTER = 0.5;                      // of a frame's time: a 180° shutter, as the path tracer's reference frames

  // draw the pole with its axis at px, the camera at zoom z, turned a radians, turning v radians a second, for a frame dt long
  function draw(px, z, a, v, dt) {
    if (!tex.whole || gl.isContextLost()) return false;
    x = px; zoom = z; turn = a; span = v * SHUTTER * dt;
    // how far the drum's face travels on the canvas while the shutter is open, in its pixels: the stitches are looked
    // at once for each pixel of it, up to sixteen times (beyond that the looks are scattered, see the shader)
    const smear = Math.abs(span) * L.drum * z * dpr * quality;
    looks = Math.max(1, Math.min(16, Math.ceil(smear)));
    const left = snap(px - L.frameW / 2);
    if (left !== shownX) { canvas.style.transform = `translate3d(${left}px,${snap((L.H - L.size) / 2)}px,0)`; shownX = left; }
    const cw = canvas.width, ch = canvas.height;
    gl.uniform1f(U.uShift, (px - L.frameW / 2 - left) * dpr * quality);
    gl.viewport(0, 0, cw, ch);
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    // at its own size the pole and its shadow keep to the right of 0.3 of the frame: nothing is worked out left of it
    if (z <= 1.001) { const x0 = Math.floor(0.3 * cw); gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, 0, cw - x0, ch); }
    const useClose = tex.close && z > 1.02;
    gl.uniform2f(U.uRes, cw, ch); gl.uniform1f(U.uZoom, z); gl.uniform1f(U.uClose, useClose ? F.close : 0);
    gl.uniform1f(U.uTurn, ((a % TAU) + TAU) % TAU); gl.uniform1f(U.uSpan, span); gl.uniform1i(U.uLooks, looks); gl.uniform1f(U.uScatter, smear > 24 ? 1 : 0);
    gl.uniform1f(U.uSeed, (seed = (seed + 1) % 64));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  // --- keeping up ---
  // Over two seconds at rest: the frames' mean length. Much over a 60th of a second, twice running, and the canvas is
  // drawn with three quarters of its pixels each way, then half. If the frames are no shorter for it, the canvas was
  // not what held them (a screen that runs slower, a busy machine): it is put back and left alone.
  // Frames a tenth of a second long and more are not a slow page but a page held back (a tab in the background is
  // given a frame a second): nothing can be told from them, and a step that was being tried is undone.
  const KEEP = { window: 2, slow: 1000 / 48, heldBack: 100, gain: 0.85, floor: 0.5 };
  let probe = null, verdicts = [], tried = null, settled = false, slowRuns = 0;
  function keepingUp(now) {
    if (settled || mode !== 'idle' || held || qs.has('quality')) { probe = null; return; }
    if (!probe) { probe = { t: now, n: 0 }; return; }
    probe.n++;
    const T = now - probe.t;
    if (T < KEEP.window * 1000) return;
    const mean = T / probe.n; probe = null;
    if (mean > KEEP.heldBack) { slowRuns = 0; if (tried) { quality = tried.quality; tried = null; resize(); } return; }
    verdicts.push({ quality, ms: +mean.toFixed(2) }); if (verdicts.length > 8) verdicts.shift();
    if (tried) {                                             // the first count after drawing smaller
      if (mean > KEEP.gain * tried.ms) { quality = tried.quality; settled = true; resize(); }
      tried = null; slowRuns = 0; return;
    }
    slowRuns = mean > KEEP.slow ? slowRuns + 1 : 0;
    if (slowRuns >= 2 && quality > KEEP.floor) { tried = { quality, ms: mean }; quality = Math.max(KEEP.floor, quality - 0.25); slowRuns = 0; resize(); }
  }

  // --- the pole's own motion ---
  let own = INTRO.spinIdle;                 // its own speed at rest (window.pole.rate)
  let base = own;                           // its speed now, before a hovered area quickens it: a flick's speed, fading back to its own
  let boost = 0, boostTo = 0;               // an area hovered: faster (at once: it answers the hand on the link)
  const quick = () => 1 + 1.6 * boost;
  let held = null, stood = null;            // a hand on it; a turn it is told to stand at (window.pole.hold)
  let t0 = 0;                               // the intro's start on the page's clock
  let lead = 0;                             // how far the pole turned in place before that clock started (playIntro)
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.1, Math.max(1 / 240, (now - last) / 1000)); last = now;
    if (mode === 'intro') {
      const t = (now - t0) / 1000;
      if (t >= INTRO_END) { turn = turnAt(INTRO_END) + lead + (t - INTRO_END) * INTRO.spinIdle; base = rate = INTRO.spinIdle; toIdle(); }
      else { const pose = filmPose(t, L); if (draw(pose.x, pose.zoom, turnAt(t) + lead, turnRate(t), dt)) reveal(pose.reveal); }
    }
    if (mode === 'idle') {
      boost += (boostTo - boost) * (1 - Math.exp(-dt / 0.35));
      if (stood !== null) { rate = (stood - turn) / dt; turn = stood; }
      else if (held) { if (now - held.t > 90) held.speed = 0; rate = held.speed; }   // the hand has it: the turn is set as the hand moves
      else { base += (own - base) * (1 - Math.exp(-dt / 0.9)); rate = base * quick(); turn += rate * dt; }
      draw(L.xRight, 1, turn, Math.abs(rate) > 40 ? 0 : rate, dt);
      reveal(Infinity);
      keepingUp(now);
    }
    kick();
  }
  const kick = () => { if (!raf && !document.hidden && (mode === 'intro' || mode === 'idle')) raf = requestAnimationFrame(frame); };

  // marks on the browser's own timeline (its performance tools show them): the passes in, the intro's clock started,
  // the pole at rest. For finding out where a late frame fell.
  const mark = (name) => { try { performance.mark(name); } catch { /* a browser without it */ } };
  function toIdle() {
    if (mode === 'idle') return;
    mode = 'idle'; probe = null; mark('pole:rest');
    store('sessionStorage', 'yc-intro', '1');
    wantClose = false; drop('close');
    reveal(Infinity); placeGrab(); kick();
  }
  function playIntro() {
    wantClose = true;
    if (pics.close && !tex.close) tex.close = upload(pics.close, 4);
    mode = 'intro'; shownReveal = null; reveal(0); placeGrab();
    // The opening picture is drawn, and the card made to finish it, BEFORE the clock starts: whatever has to be got
    // ready for a first frame (the shader, eight pictures on their way to the card) is paid for then, and not out of
    // the performance's first moments. And the clock still waits: a page's first frames come unevenly (on a sharp
    // screen its letters are being drawn for the first time, under the matte), so the pole turns in place at its
    // opening speed until two frames in a row have come on time (a third of a second at most), and the performance
    // takes over from wherever the pole has got to (lead: that much turn, carried through the intro).
    const first = filmPose(0, L);
    lead = 0; t0 = 0;
    draw(first.x, first.zoom, turnAt(0), turnRate(0), 1 / 60); gl.finish();
    cancelAnimationFrame(raf);
    let began = 0, before = 0, even = 0;
    const warm = (now) => {
      raf = 0;
      if (mode !== 'intro') { kick(); return; }            // skipped meanwhile: the pole at rest takes the frames from here
      if (!began) { began = before = now; raf = requestAnimationFrame(warm); return; }
      const gap = now - before; before = now;
      lead += INTRO.spinIntro * Math.min(gap, 100) / 1000;
      even = gap < 24 ? even + 1 : 0;
      if (even >= 2 || now - began > 340) { mark('pole:intro'); t0 = now; last = now; frame(now); return; }
      draw(first.x, first.zoom, turnAt(0) + lead, INTRO.spinIntro, gap / 1000);
      raf = requestAnimationFrame(warm);
    };
    raf = requestAnimationFrame(warm);
  }

  // looking at one moment (captures, tests): the intro at t seconds, or at rest −t seconds on for t < 0. The blur is
  // that of a 60th of a second's frame, as the path tracer's reference frames have it.
  // (whole: the pole is stood on a whole pixel, so the picture can be set against a reference pixel for pixel.)
  async function renderAt(t, { whole: onPixel = false } = {}) {
    mode = 'manual'; cancelAnimationFrame(raf); raf = 0; placeGrab();
    if (!tex.close && pics.close) { wantClose = true; tex.close = upload(pics.close, 4); }
    const at = t < 0 ? INTRO_END - t : Math.min(t, INTRO_END);
    const pose = t < 0 ? { x: L.xRight, zoom: 1, reveal: Infinity, phase: 'idle' } : filmPose(at, L);
    if (onPixel) pose.x = snap(pose.x - L.frameW / 2) + L.frameW / 2;
    draw(pose.x, pose.zoom, turnAt(at), turnRate(at), 1 / 60); reveal(pose.reveal);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { ...pose, reveal: pose.reveal === Infinity ? 'all' : pose.reveal, layout: L, dpr, at, turn: turnAt(at) * 360 / TAU, span: span * 360 / TAU, looks, canvas: [canvas.width, canvas.height], left: shownX };
  }

  // --- a hand on the pole: it follows, keeps the speed it is let go with, and settles back to its own ---
  const grab = document.createElement('div');
  grab.id = 'pole-grab'; grab.setAttribute('aria-hidden', 'true');
  document.body.append(grab);
  function placeGrab() {
    const on = mode === 'idle';
    grab.hidden = !on;
    if (on) grab.style.cssText = `left:${L.xRight - L.reach}px;top:${(L.H - F.height * L.size) / 2}px;width:${2 * L.reach}px;height:${F.height * L.size}px`;
  }
  grab.addEventListener('pointerdown', (e) => {
    if (mode !== 'idle' || stood !== null) return;
    held = { id: e.pointerId, x: e.clientX, t: e.timeStamp, speed: 0 };
    grab.setPointerCapture(e.pointerId); grab.classList.add('held'); e.preventDefault();
  });
  grab.addEventListener('pointermove', (e) => {
    if (!held || e.pointerId !== held.id) return;
    // the surface under the hand goes where the hand goes: a hand's width of travel is that much of the drum's turn
    const d = (e.clientX - held.x) / L.drum, dt = Math.max(1, e.timeStamp - held.t) / 1000;
    turn += d;
    held.speed += (d / dt - held.speed) * Math.min(1, dt / 0.06);        // its speed, eased over a few moves
    held.x = e.clientX; held.t = e.timeStamp;
    kick();
  });
  const letGo = (e) => {
    if (!held || e.pointerId !== held.id) return;
    rate = e.timeStamp - held.t > 120 ? 0 : Math.max(-30, Math.min(30, held.speed));   // a hand that had stopped lets it go at rest
    base = rate / quick();
    held = null; grab.classList.remove('held');
  };
  grab.addEventListener('pointerup', letGo); grab.addEventListener('pointercancel', letGo);

  function skip() { if (mode === 'intro') { turn = (t0 ? turnAt(Math.max(0, (performance.now() - t0) / 1000)) : 0) + lead; base = rate = INTRO.spinIntro; toIdle(); } }
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(type, skip, { passive: true });
  for (const b of document.querySelectorAll('[data-spin]')) {
    const on = () => { boostTo = 1; kick(); }, off = () => { boostTo = 0; };
    b.addEventListener('pointerenter', on); b.addEventListener('pointerleave', off);
    b.addEventListener('focus', on); b.addEventListener('blur', off);
  }
  document.querySelector('[data-replay]')?.addEventListener('click', (e) => { e.stopPropagation(); playIntro(); });
  const onResize = () => { if (resize()) { shownX = null; if (mode === 'manual') draw(x, zoom, turn, 0, 1 / 60); else kick(); } };
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(root);
  window.addEventListener('resize', onResize);
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = performance.now(); return; }
    const now = performance.now();
    if (mode === 'intro' && hiddenAt) t0 += now - hiddenAt;            // the intro waits while nobody is looking
    last = now; probe = null; kick();
  });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
  canvas.addEventListener('webglcontextrestored', () => { setup(); shownX = null; kick(); });

  resize(); setup();
  window.pole = {
    renderAt, layout: () => L, bake: F, size: S,
    state: () => ({ mode, x, zoom, turn: turn * 360 / TAU, rate, looks, quality, dpr, canvas: [canvas.width, canvas.height], close: !!tex.close, verdicts: [...verdicts] }),
    get rate() { return own; }, set rate(v) { own = +v || 0; kick(); },
    spin(v) { rate = +v || 0; base = rate / quick(); kick(); },
    hold(degrees) { stood = (degrees === undefined ? turn : degrees * TAU / 360); kick(); },
    free() { stood = null; base = own; kick(); },
  };
  if (qs.has('quality')) { quality = Math.max(0.25, Math.min(1, +qs.get('quality') || 1)); resize(); }

  // window.pole.ready: the passes are in and the first picture is up (a capture waits for it before it asks for moments)
  window.pole.ready = (async () => {
    // The page does not wait on its ornament. If the passes are not in after three and a half seconds (a slow line),
    // the page is uncovered as it is, and the pole simply stands at its place when it arrives: no intro to a reader
    // who has already begun to read.
    let late = false;
    const patience = setTimeout(() => { late = true; reveal(Infinity); }, 3500);
    try { pics.whole = await whole; } catch { clearTimeout(patience); cancelAnimationFrame(raf); canvas.hidden = true; grab.remove(); stillOnly('the passes would not load'); return; }
    tex.whole = upload(pics.whole, 0); mark('pole:passes');
    const fonts = Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]);
    // the close-up is wanted for the intro only: wait for it a little, and go without it if it is slow (the whole
    // pole's passes, enlarged, then stand in for the first half second)
    if (wantClose && !late) { pics.close = await Promise.race([close, new Promise((r) => setTimeout(() => r(null), 2500))]); if (pics.close) tex.close = upload(pics.close, 4); }
    else close.then((set) => { pics.close = set; });
    clearTimeout(patience);
    if (frozen !== null) { await renderAt(frozen); return; }
    if (wantIntro && !late) {
      await fonts;
      // a page opened in a background tab performs when it is first looked at, not to an empty room
      if (document.hidden) await new Promise((ok) => { const on = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', on); ok(); } }; document.addEventListener('visibilitychange', on); });
      playIntro();
    } else { turn = turnAt(INTRO_END); base = rate = INTRO.spinIdle; last = performance.now(); toIdle(); }
  })();
}
