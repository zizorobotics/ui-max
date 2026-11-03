// Feedback buffers: what makes trails, slit-scan, reaction–diffusion and long exposures possible.
//   History: two textures; read the previous frame, write this one, swap.
//   Accumulator: a float32 running sum and count, for averaging many frames (motion blur, long exposure).

import { Texture, TextureUsage as T } from './resources.js';
import { screenPass } from './post.js';

export class History {
  constructor(engine, { label = 'history', width, height, format = 'rgba16float', storage = false } = {}) {
    this.engine = engine; this.label = label; this.width = width; this.height = height; this.format = format;
    const usage = T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_SRC | T.COPY_DST | (storage ? T.STORAGE_BINDING : 0);
    this.tex = [0, 1].map((i) => new Texture(engine, { label: `${label}/${i}`, width, height, format, usage }));
    this.cur = 0; this.frames = 0;
  }
  get prev() { return this.tex[this.cur]; }
  get next() { return this.tex[1 - this.cur]; }
  // graph handles for this frame: read `prev`, write `next`; call swap() after endFrame
  use(graph) {
    const prev = graph.import(`${this.label}/prev`, this.prev), next = graph.import(`${this.label}/next`, this.next);
    graph.keep(next);
    return { prev, next };
  }
  swap() { this.cur = 1 - this.cur; this.frames++; }
  // zero both (a fresh start for a deterministic run)
  clear(graph) {
    for (const t of this.tex) { const h = graph.import(`${this.label}/clear`, t); graph.pass(`${this.label}: clear`, { color: [{ handle: h, clear: { r: 0, g: 0, b: 0, a: 0 } }], sideEffects: true }, () => {}); }
    this.frames = 0;
  }
  destroy() { this.tex.forEach((t) => t.destroy()); }

  // the standard trail: next = prev (sampled back along a flow) * decay + src.
  //   flow: WGSL expression for a uv displacement, e.g. "vec2f(0.002, 0.0)" or "curl-like noise"; empty = none
  trail(graph, src, { decay = 0.95, flow = 'vec2f(0.0)', add = 1, blur = 0 } = {}) {
    const { prev, next } = this.use(graph);
    screenPass(graph, { name: `${this.label}: trail`, out: next, inputs: { prev, src }, params: { decay, add, blur },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let uv = i.uv;
  let flow = ${flow};
  var p = textureSample(prev, linear, uv - flow).rgb;
  if (U.blur > 0.0) {
    let px = F.invRes * U.blur;
    p = (p * 4.0 + textureSample(prev, linear, uv - flow + vec2f(px.x, 0.0)).rgb + textureSample(prev, linear, uv - flow - vec2f(px.x, 0.0)).rgb
       + textureSample(prev, linear, uv - flow + vec2f(0.0, px.y)).rgb + textureSample(prev, linear, uv - flow - vec2f(0.0, px.y)).rgb) / 8.0;
  }
  var s = textureSample(src, nearest, uv).rgb;
  // never let a NaN into the history: it would stay forever
  p = select(p, vec3f(0.0), p != p); s = select(s, vec3f(0.0), s != s);
  p = min(p, vec3f(6.0e4)); s = min(s, vec3f(6.0e4));   // and no infinities: rgba16float tops out at 65504
  return vec4f(p * U.decay + s * U.add, 1.0);
}` });
    return next;
  }

  // slit-scan: each frame shifts the history by one row/column and writes one line of the source
  slitscan(graph, src, { axis = 'x', line = 0.5, speed = 1 } = {}) {
    const { prev, next } = this.use(graph);
    const isX = axis === 'x';
    screenPass(graph, { name: `${this.label}: slitscan`, out: next, inputs: { prev, src }, params: { line, speed },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let shift = ${isX ? 'vec2f(U.speed * F.invRes.x, 0.0)' : 'vec2f(0.0, U.speed * F.invRes.y)'};
  let p = textureSample(prev, nearest, i.uv - shift).rgb;
  let s = textureSample(src, nearest, ${isX ? 'vec2f(U.line, i.uv.y)' : 'vec2f(i.uv.x, U.line)'}).rgb;
  let atEdge = ${isX ? 'i.uv.x < U.speed * F.invRes.x' : 'i.uv.y < U.speed * F.invRes.y'};
  return vec4f(select(p, s, atEdge), 1.0);
}` });
    return next;
  }
}

export class Accumulator {
  constructor(engine, { label = 'accum', width, height } = {}) {
    this.hist = new History(engine, { label, width, height, format: 'rgba32float' });
    this.count = 0; this.label = label;
  }
  // add a frame (weight 1 unless given); returns the running-sum handle
  add(graph, src, { weight = 1 } = {}) {
    const { prev, next } = this.hist.use(graph);
    screenPass(graph, { name: `${this.label}: add`, out: next, inputs: { prev, src }, params: { weight },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureSample(prev, nearest, i.uv) + vec4f(textureSample(src, nearest, i.uv).rgb * U.weight, U.weight); }` });
    this.count++;
    return next;
  }
  // the average so far, as rgba16float
  resolve(graph, sum) {
    const out = graph.texture(`${this.label}: mean`, { format: 'rgba16float', width: this.hist.width, height: this.hist.height });
    screenPass(graph, { name: `${this.label}: resolve`, out, inputs: { sum },
      fs: `@fragment fn fs(i: VSOut) -> @location(0) vec4f { let s = textureSample(sum, nearest, i.uv); return vec4f(s.rgb / max(s.a, 1e-6), 1.0); }` });
    return out;
  }
  swap() { this.hist.swap(); }
  clear(graph) { this.hist.clear(graph); this.count = 0; }
  destroy() { this.hist.destroy(); }
}
