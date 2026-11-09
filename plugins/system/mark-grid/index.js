// system/mark-grid (type-as-matter-2, for arena-10025454; also arena-11579709): a grid of one mark whose tone in each
// cell is read from data (rows of digits: a transcribed letter bitmap) or from a layer at the cell's centre (a set word,
// a picture). Letters made of what they are printed with: slanted dashes, star outlines, dots, bricks. DESIGN.md has the
// process.
//
// { "type": "markGrid",   (the document's "plugins": ["system/mark-grid"])
//   "origin": [x, y]   the centre of cell (0, 0) in document px;  "pitch": [px, py] (or one number)
//   "rows": ["0018810", …]   one string per grid row, one character per cell: its tone by "legend"
//   "legend": { "8": 1, "1": 0.2 }   tones 0..1 per character (default: a digit d is d / 9; '.', ' ', '0' are no mark)
//   or "sample": "@layer", "size": [cols, rows], "channel": "alpha" | "luma", "level": 0.5, "soft": 0.05,
//      "on": 1, "off": 0   (each cell reads the layer at its centre: tone = mix(off, on, smoothstep(level ± soft)))
//   "mark": { "shape": "dash" | "capsule" | "disc" | "box" | "star",
//             "size": [w, h] (dash: width across, height; capsule: width, length; box: w, h; disc: [d, d]; star: tip to tip),
//             "lean": 0 (dash: px its top sits right of its bottom), "angle": 0 (capsule, box: degrees clockwise),
//             "waist": 0.293 (star: its narrowest point on the diagonal, a share of the half span; 0.5 is a diamond),
//             "stroke": 0 (px: an outline this wide instead of a fill) },
//   "edge": 1 (px of the antialiasing ramp; wider for a soft frame), "ink": "#ffffff", "gamma": "srgb" | "linear",
//   "blend": "premultiplied" }
// Tones scale the ink: a dim cell is the ink at that share. Marks may reach past their cell (a star wider than a
// half-pitch grid): the neighbour search covers them. Pure parts run in node: test.mjs.

export const MAX_CELLS = 65536;
export const SHAPES = ['dash', 'capsule', 'disc', 'box', 'star'];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const f = (v) => (Number.isInteger(v) ? `${v}.0` : `${+v.toFixed(6)}`);

// '#rrggbb' (sRGB) → linear; [r, g, b] is already linear (the document's convention)
export function linearRGB(v, where) {
  if (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(isNum)) return v.slice(0, 3);
  const m = typeof v === 'string' && /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(v);
  if (!m) throw new Error(`mark-grid: ${where} must be '#rrggbb' or [r, g, b] (linear), got ${JSON.stringify(v)}`);
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
}

const pair = (v, where) => {
  if (isNum(v)) return [v, v];
  if (Array.isArray(v) && v.length === 2 && v.every(isNum)) return v;
  throw new Error(`mark-grid: ${where} must be a number or [x, y], got ${JSON.stringify(v)}`);
};

// the mark as data: shape, half sizes, lean, angle, stroke, and how many cells it can reach past its own
export function markOf(m, pitch) {
  const mk = m ?? {};
  const shape = mk.shape ?? 'dash';
  if (!SHAPES.includes(shape)) throw new Error(`mark-grid: mark.shape must be one of ${SHAPES.join(', ')}, got "${shape}"`);
  const size = pair(mk.size ?? [pitch[0] * 0.5, pitch[1] * 0.9], 'mark.size');
  if (!(size[0] > 0 && size[1] > 0)) throw new Error(`mark-grid: mark.size must be px > 0, got ${JSON.stringify(mk.size)}`);
  const lean = mk.lean ?? 0, angle = mk.angle ?? 0, stroke = mk.stroke ?? 0, waist = mk.waist ?? 1 - Math.SQRT1_2;
  for (const [k, v] of [['lean', lean], ['angle', angle], ['stroke', stroke], ['waist', waist]]) if (!isNum(v)) throw new Error(`mark-grid: mark.${k} must be a number, got ${JSON.stringify(v)}`);
  if (stroke < 0) throw new Error(`mark-grid: mark.stroke must be px >= 0, got ${stroke}`);
  if (!(waist > 0 && waist < 0.5)) throw new Error(`mark-grid: mark.waist (the star's narrowest point on its diagonal, a share of its half span) must be in (0, 0.5), got ${waist}`);
  // the mark's farthest point from its centre, and the cells that can see it
  const ext = Math.hypot(size[0] / 2 + Math.abs(lean) / 2, size[1] / 2) + stroke + 2;
  const reach = [Math.ceil(ext / pitch[0]), Math.ceil(ext / pitch[1])];
  if (reach[0] > 4 || reach[1] > 4) throw new Error(`mark-grid: a mark ${size.join(' x ')} px reaches ${reach.join(' x ')} cells past its own on a ${pitch.join(' x ')} pitch; at most 4 (a smaller mark or a coarser grid)`);
  return { shape, w: size[0], h: size[1], lean, angle, stroke, waist, reach };
}

// the star's corner circle: centred on the diagonal at (c, c), through both tips (1, 0), (0, 1) and the waist (w, w),
// in units of the half span (w = 1 - 1/sqrt 2 is a circle of radius 1 about the corner itself)
export function starArc(w) {
  const c = (1 - 2 * w * w) / (2 * (1 - 2 * w));
  return { c, r: Math.SQRT2 * (c - w) };
}

// the tones as data: rows of characters through the legend (pure)
export function toneTable(spec) {
  const rows = spec.rows;
  if (!Array.isArray(rows) || !rows.length || !rows.every((r) => typeof r === 'string')) throw new Error('mark-grid: "rows" must list strings, one character per cell (or give "sample": "@layer" and "size")');
  const cols = Math.max(...rows.map((r) => r.length));
  const n = cols * rows.length;
  if (n > MAX_CELLS) throw new Error(`mark-grid: ${n} cells, at most ${MAX_CELLS} in one system`);
  const legend = spec.legend ?? {};
  for (const [k, v] of Object.entries(legend)) if (k.length !== 1 || !isNum(v) || v < 0 || v > 1) throw new Error(`mark-grid: legend entries map one character to a tone 0..1, got ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const tone = (ch) => {
    if (ch in legend) return legend[ch];
    if (ch === '.' || ch === ' ' || ch === undefined) return 0;
    if (/[0-9]/.test(ch)) return Number(ch) / 9;
    throw new Error(`mark-grid: the character "${ch}" is neither a digit nor in the legend`);
  };
  const t = new Uint8Array(n);
  rows.forEach((r, k) => { for (let j = 0; j < cols; j++) t[k * cols + j] = Math.round(255 * tone(r[j])); });
  return { cols, rows: rows.length, tones: t };
}

// the tones packed four to a word for a private WGSL array
export function packTones(t) {
  const words = new Uint32Array(Math.max(1, Math.ceil(t.length / 4)));
  for (let i = 0; i < t.length; i++) words[i >> 2] |= t[i] << ((i & 3) * 8);
  return words;
}

// the mark's signed distance (negative inside) at q, local to its cell's centre
function markWGSL(mk) {
  const hw = f(mk.w / 2), hh = f(mk.h / 2);
  let body;
  if (mk.shape === 'dash') {
    // a parallelogram with level ends: its axis leans so the top sits `lean` px right of the bottom
    const k = mk.lean / mk.h, cosA = 1 / Math.sqrt(1 + k * k);
    body = `let s = q.x + q.y * ${f(k)};\n  var d = max((abs(s) - ${hw}) * ${f(cosA)}, abs(q.y) - ${hh});`;
  } else if (mk.shape === 'capsule') {
    const a = (mk.angle * Math.PI) / 180, ax = Math.sin(a), ay = -Math.cos(a), half = Math.max(mk.h / 2 - mk.w / 2, 0);
    body = `let u = vec2f(${f(ax)}, ${f(ay)});\n  let t = clamp(dot(q, u), ${f(-half)}, ${f(half)});\n  var d = length(q - u * t) - ${hw};`;
  } else if (mk.shape === 'disc') {
    body = `var d = length(q / vec2f(${hw}, ${hh})) * min(${hw}, ${hh}) - min(${hw}, ${hh});`;
  } else if (mk.shape === 'box') {
    const a = (-mk.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    body = `let r = vec2f(${f(c)} * q.x - ${f(s)} * q.y, ${f(s)} * q.x + ${f(c)} * q.y);\n  let e = abs(r) - vec2f(${hw}, ${hh});\n  var d = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0);`;
  } else {
    // a concave four-point star: the square inside its tips minus a disc off each corner through two tips (its
    // centre on the diagonal, set by how narrow the waist is)
    const sx = mk.w / 2, sy = mk.h / 2, { c, r } = starArc(mk.waist);
    body = `let a = abs(q) / vec2f(${f(sx)}, ${f(sy)});\n  let sq = max(a.x, a.y) - 1.0;\n  let cd = ${f(r)} - length(a - vec2f(${f(c)}, ${f(c)}));\n  var d = max(sq, cd) * ${f(Math.min(sx, sy))};`;
  }
  const stroke = mk.stroke > 0 ? `\n  d = abs(d) - ${f(mk.stroke / 2)};` : '';
  return `fn mg_mark(q: vec2f) -> f32 {\n  ${body}${stroke}\n  return d;\n}`;
}

// the fragment shader for this grid (pure)
export function gridWGSL(spec) {
  const pitch = pair(spec.pitch ?? 10, 'pitch');
  if (!(pitch[0] > 0 && pitch[1] > 0)) throw new Error(`mark-grid: pitch must be px > 0, got ${JSON.stringify(spec.pitch)}`);
  const mk = markOf(spec.mark, pitch);
  const sample = typeof spec.sample === 'string';
  if (sample && spec.sample[0] !== '@') throw new Error(`mark-grid: sample must name a layer ("@name"), got "${spec.sample}"`);
  if (sample && spec.rows) throw new Error('mark-grid: give "rows" or "sample", not both');
  let cols, nrows, toneFn, header;
  if (sample) {
    [cols, nrows] = pair(spec.size, 'size (the grid in cells, with "sample")').map((v) => Math.round(v));
    if (cols * nrows > MAX_CELLS || cols < 1 || nrows < 1) throw new Error(`mark-grid: size ${cols} x ${nrows} must be 1..${MAX_CELLS} cells`);
    const ch = spec.channel ?? 'alpha';
    if (ch !== 'alpha' && ch !== 'luma') throw new Error(`mark-grid: channel must be alpha or luma, got "${ch}"`);
    header = `// system/mark-grid: ${cols} x ${nrows} cells read from ${spec.sample} (${ch}), mark ${mk.shape}`;
    const read = ch === 'alpha' ? 'v.a' : 'dot(v.rgb, vec3f(0.2126, 0.7152, 0.0722))';
    toneFn = `fn mg_tone(j: i32, k: i32) -> f32 {
  if (j < 0 || k < 0 || j >= ${cols} || k >= ${nrows}) { return 0.0; }
  let c = U.origin + vec2f(f32(j), f32(k)) * U.pitch;
  let v = textureSampleLevel(src, linear, c / vec2f(textureDimensions(src)), 0.0);
  let x = ${read};
  return mix(U.off, U.on, smoothstep(U.level - U.soft, U.level + U.soft + 1e-6, x));
}`;
  } else {
    const T = toneTable(spec);
    cols = T.cols; nrows = T.rows;
    const words = packTones(T.tones);
    header = `// system/mark-grid: ${cols} x ${nrows} cells from rows (tones packed 4 per word), mark ${mk.shape}`;
    toneFn = `var<private> MG_T: array<u32, ${words.length}> = array<u32, ${words.length}>(
${Array.from(words, (w) => `${w}u`).join(', ').replace(/(([^,]*,){16})/g, '$1\n')});
fn mg_tone(j: i32, k: i32) -> f32 {
  if (j < 0 || k < 0 || j >= ${cols} || k >= ${nrows}) { return 0.0; }
  let i = u32(k * ${cols} + j);
  return f32((MG_T[i >> 2u] >> ((i & 3u) * 8u)) & 255u) / 255.0;
}`;
  }
  const [rx, ry] = mk.reach;
  return `${header}
${toneFn}
${markWGSL(mk)}
// gamma 'srgb': the edge laid on as display-space alpha (as shapes.js does for 2D-tool references)
fn mg_lin(s: f32) -> f32 { return select(pow((s + 0.055) / 1.055, 2.4), s / 12.92, s <= 0.04045); }
fn mg_srgb(l: f32) -> f32 { return select(1.055 * pow(max(l, 1e-9), 1.0 / 2.4) - 0.055, l * 12.92, l <= 0.0031308); }
fn mg_gamma_alpha(a: f32, c: vec3f) -> f32 {
  let m = saturate(max(max(c.r, c.g), c.b));
  let ms = mg_srgb(m);
  let x = saturate(a);
  if (m >= 0.214) { return mg_lin(x * ms) / max(m, 1e-6); }
  return (1.0 - mg_lin(1.0 - x * (1.0 - ms))) / max(1.0 - m, 1e-6);
}
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let p = i.pos.xy;
  let g = (p - U.origin) / U.pitch;
  let j0 = i32(floor(g.x + 0.5));
  let k0 = i32(floor(g.y + 0.5));
  var best = 0.0;   // tone x coverage of the strongest mark here
  var cov = 0.0;    // its coverage
  for (var dk = -${ry}; dk <= ${ry}; dk++) {
    for (var dj = -${rx}; dj <= ${rx}; dj++) {
      let t = mg_tone(j0 + dj, k0 + dk);
      if (t <= 0.0) { continue; }
      let c = U.origin + vec2f(f32(j0 + dj), f32(k0 + dk)) * U.pitch;
      let a = clamp(0.5 - mg_mark(p - c) / max(U.edge, 1e-3), 0.0, 1.0);
      if (t * a > best) { best = t * a; cov = a; }
    }
  }
  if (cov <= 0.0) { return vec4f(0.0); }
  // the mark's colour is the ink at its tone (a share of the ink in display values when gamma is srgb)
  let tone = best / cov;
  var col = U.ink * tone;
  var a = cov;
  if (U.gamma > 0.5) {
    col = vec3f(mg_lin(mg_srgb(U.ink.r) * tone), mg_lin(mg_srgb(U.ink.g) * tone), mg_lin(mg_srgb(U.ink.b) * tone));
    a = saturate(mg_gamma_alpha(cov, col));
  }
  return vec4f(col * a, a);
}`;
}

// the live numbers (drivers resolve them every frame): the lattice, the edge, the ink, the sampling levels
export function gridParams(spec) {
  const pitch = pair(spec.pitch ?? 10, 'pitch');
  const origin = pair(spec.origin ?? [pitch[0] / 2, pitch[1] / 2], 'origin');
  const edge = spec.edge ?? 1;
  if (!isNum(edge) || edge <= 0) throw new Error(`mark-grid: edge must be px > 0, got ${JSON.stringify(spec.edge)}`);
  const gamma = spec.gamma ?? 'srgb';
  if (gamma !== 'srgb' && gamma !== 'linear') throw new Error(`mark-grid: gamma must be srgb or linear, got "${gamma}"`);
  const p = { origin, pitch, edge, ink: linearRGB(spec.ink ?? '#ffffff', 'ink'), gamma: gamma === 'srgb' ? 1 : 0 };
  for (const [k, d] of [['level', 0.5], ['soft', 0.05], ['on', 1], ['off', 0]]) {
    const v = spec[k] ?? d;
    if (!isNum(v)) throw new Error(`mark-grid: ${k} must be a number, got ${JSON.stringify(spec[k])}`);
    p[k] = v;
  }
  return p;
}

export default {
  name: 'system/mark-grid',
  systems: {
    // (ctx, spec, { name }) → one full-screen pass; the tones and the mark are set once (the WGSL is generated from
    // them), the lattice, edge, ink and sampling levels stay live
    async markGrid(ctx, spec, { name }) {
      const { screenPass } = await import('../../../lib/engine/post.js');
      const fs = gridWGSL(spec);
      let params = gridParams(spec);
      const cells = (fs.match(/: (\d+) x (\d+) cells/) ?? []).slice(1).map(Number);
      return {
        set(live) { if (live) params = gridParams({ ...spec, ...live }); },
        render(graph, { target, load, clear, ref }) {
          const inputs = {};
          if (typeof spec.sample === 'string') inputs.src = ref(spec.sample.slice(1));
          screenPass(graph, { name, out: target, inputs, params, fs, load, clear, blend: spec.blend ?? 'premultiplied' });
        },
        describe: () => ({ type: 'markGrid', cells, mark: spec.mark?.shape ?? 'dash', mode: typeof spec.sample === 'string' ? 'sample' : 'rows' }),
      };
    },
  },
};
