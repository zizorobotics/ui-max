// system/raymarch (scan-relief-1, for arena-1965622): a raymarched distance-field scene as a document system. The
// scene is the piece's own WGSL (fn map(p: vec3f) -> vec2f, optionally fn material(id, p, n) -> Material), lit by a
// sun given as azimuth and elevation (a far point light with soft shadows) and up to three more point lights, with
// ambient occlusion, drawn through the document's camera into the image or a layer, and it writes the shared depth so
// ssao and later 3D systems composite with it. Everything else is lib/engine/sdf.js's sdfPass: DESIGN.md says why.
//
// { "type": "raymarch",
//   "scene": "file:walls.wgsl",                  WGSL defining fn map(p: vec3f) -> vec2f (distance, material id)
//   "material": "file:walls-material.wgsl",      optional: fn material(id: f32, p: vec3f, n: vec3f) -> Material
//   "extra": "…",                                optional WGSL helpers shared by map and material
//   "params": { "cell": 1, "tall": 6, … },       U.name in the WGSL; live, drivable, "$param"
//   "sun": { "azimuth": 40, "elevation": 20, "intensity": 12, "color": "#fffaf0", "softness": 14 },
//            azimuth: degrees from the camera's forward (-z) toward its right (+x); elevation above the ground;
//            intensity: the light on a surface facing it; softness: the penumbra's sharpness (8 soft … 128 hard)
//   "lights": [{ "pos": [x, y, z], "color": "#…", "intensity": 30, "radius": 0.5 }],   point lights (sun + these ≤ 4)
//   "ambient": [0.2, 0.21, 0.24] | "#…",          scaled by occlusion
//   "steps": 160, "maxDist": 400, "epsilon": 0.002, "stepScale": 0.9, "ao": true, "aoDistance": 0.8,
//   "shadows": "soft" | "hard" | "none", "shadowBias": 0.03, "background": "transparent" | [r, g, b] | "#…",
//   "depth": true }                               write the shared depth (default)

const { sdfPass } = globalThis.GPUBufferUsage ? await import('../../../lib/engine/sdf.js') : { sdfPass: null };

const D2R = Math.PI / 180;
const MAX_LIGHTS = 4;

// '#rgb' / '#rrggbb' (sRGB) or [r, g, b] (linear) or a number → linear [r, g, b]
export function linear(c, fallback = [1, 1, 1]) {
  if (c == null) return fallback;
  if (typeof c === 'number') return [c, c, c];
  if (typeof c === 'string') {
    let h = c.trim().replace(/^#/, '');
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`raymarch: bad colour "${c}" (use '#rrggbb' sRGB or [r, g, b] linear)`);
    return [0, 2, 4].map((k) => { const s = parseInt(h.slice(k, k + 2), 16) / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
  }
  if (Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every((v) => Number.isFinite(+v))) return [+c[0], +c[1], +c[2]];
  throw new Error(`raymarch: bad colour ${JSON.stringify(c)}`);
}

// the sun as the engine's light: a point `distance` away along (azimuth, elevation), bright enough that a surface
// facing it receives `intensity` (the engine's lights fall off with the square of the distance), its radius set so the
// penumbra's sharpness is `softness`
export function sunLight(sun = {}) {
  const az = (sun.azimuth ?? 0) * D2R, el = (sun.elevation ?? 30) * D2R, R = sun.distance ?? 1000;
  if (!(R > 0)) throw new Error(`raymarch: sun.distance must be above 0, got ${sun.distance}`);
  const dir = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  const softness = Math.min(128, Math.max(2, sun.softness ?? 14));
  return { pos: dir.map((v) => v * R), color: linear(sun.color), intensity: (sun.intensity ?? 3) * R * R, radius: R / softness };
}

// the lights sdfPass takes: the sun first, then the point lights, at most four
export function lightsOf(spec) {
  const out = [];
  if (spec.sun) out.push(sunLight(spec.sun));
  for (const l of spec.lights ?? []) {
    if (!Array.isArray(l.pos) || l.pos.length !== 3) throw new Error(`raymarch: a light needs "pos": [x, y, z], got ${JSON.stringify(l)}`);
    out.push({ pos: l.pos.map(Number), color: linear(l.color), intensity: l.intensity ?? 1, radius: l.radius ?? 0.1 });
  }
  if (out.length > MAX_LIGHTS) throw new Error(`raymarch: at most ${MAX_LIGHTS} lights (the sun counts as one), got ${out.length}`);
  return out;
}

// the spec's WGSL must define map(); a material in the scene string would clash with the default one
export function checkSpec(spec) {
  if (typeof spec.scene !== 'string' || !/fn\s+map\s*\(/.test(spec.scene)) {
    throw new Error('raymarch: "scene" must be WGSL (or "file:…") defining fn map(p: vec3f) -> vec2f');
  }
  if (spec.material == null && /fn\s+material\s*\(/.test(spec.scene)) {
    throw new Error('raymarch: the scene defines fn material(): give it as "material" (its own string or file) instead');
  }
  if (spec.material != null && (typeof spec.material !== 'string' || !/fn\s+material\s*\(/.test(spec.material))) {
    throw new Error('raymarch: "material" must be WGSL defining fn material(id: f32, p: vec3f, n: vec3f) -> Material');
  }
  lightsOf(spec);
  return true;
}

export default {
  name: 'system/raymarch',
  systems: {
    // (ctx, spec, { name }) → a drawable: render(graph, { target, load, clear, depth, t }) and set(live)
    raymarch(ctx, spec, { name } = {}) {
      checkSpec(spec);
      let cur = { ...spec, params: { ...(spec.params ?? {}) } };
      return {
        depth: spec.depth !== false,
        set(live) {
          if (!live) return;
          cur = { ...cur, ...live, params: { ...cur.params, ...(live.params ?? {}) } };
        },
        render(graph, { target, load, clear, depth }) {
          // misses keep what the target holds; on a first draw they show the document's background
          const bg = cur.background != null && cur.background !== 'transparent' ? linear(cur.background)
            : (load === 'clear' && clear && clear.a === 1 ? [clear.r, clear.g, clear.b] : 'transparent');
          sdfPass(graph, {
            name: name ?? 'raymarch', out: target, depth: depth?.handle ?? null, depthLoad: depth?.load, load,
            scene: spec.scene, material: spec.material ?? null, extra: spec.extra ?? '',
            lights: lightsOf(cur), ambient: linear(cur.ambient, [0.03, 0.03, 0.035]), params: cur.params,
            steps: cur.steps ?? 160, maxDist: cur.maxDist ?? 100, epsilon: cur.epsilon ?? 1e-3, ao: cur.ao ?? true,
            aoDistance: cur.aoDistance ?? 0.3, shadows: cur.shadows ?? 'soft', shadowBias: cur.shadowBias ?? 0.02,
            stepScale: cur.stepScale ?? 1, background: bg,
          });
        },
        describe: () => ({ type: 'raymarch', lights: lightsOf(cur).length, params: Object.keys(cur.params) }),
        destroy() {},
      };
    },
  },
};
