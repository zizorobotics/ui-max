// effect/shear: reads a layer or the frame back through a skew about an origin: type sheared as data, an italic made
// by a horizontal skew, a word whose baseline climbs by a vertical one (stems stay upright). DESIGN.md has the process
// and the measurements it was built from (arena-179934).
// post.js reads GPU enums when it loads and Node has none, so the gate's node test could not import this file with a
// plain import (bots 1-bit-stipple-1 and op-warp-1 hit that): load it only where a GPU exists, else leave the name empty.
const { screenPass } = globalThis.GPUBufferUsage ? await import('../../../lib/engine/post.js') : { screenPass: null };

const D2R = Math.PI / 180;

// ---- the CPU twins of the shader's arithmetic (the test checks the claims in the docs with them) -----------------
// the forward map of `skew: [ax, ay]` about `origin`, the shape system's convention (lib/engine/shapes.js):
// x' = ox + (x - ox) + tan(ax) (y - oy), y' = oy + tan(ay) (x - ox) + (y - oy)
export function skewPoint([x, y], skew = [0, 0], origin = [0, 0]) {
  const tx = Math.tan(skew[0] * D2R), ty = Math.tan(skew[1] * D2R);
  const dx = x - origin[0], dy = y - origin[1];
  return [origin[0] + dx + tx * dy, origin[1] + ty * dx + dy];
}
// where the output pixel p reads the source: the inverse map (what the shader does per pixel)
export function sourceOf([x, y], skew = [0, 0], origin = [0, 0]) {
  const tx = Math.tan(skew[0] * D2R), ty = Math.tan(skew[1] * D2R);
  const det = 1 - tx * ty;
  const dx = x - origin[0], dy = y - origin[1];
  return [origin[0] + (dx - tx * dy) / det, origin[1] + (dy - ty * dx) / det];
}
// the skew angle (degrees) of a measured slope: a slant of `slope` px per px (rows: x per y; columns: y per x)
export const skewOfSlope = (slope) => Math.atan(slope) / D2R;

const FS = /* wgsl */ `
@fragment fn fs(i: VSOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(src));
  let d = i.pos.xy - U.origin;
  let q = U.origin + vec2f(d.x - U.tx * d.y, d.y - U.ty * d.x) / (1.0 - U.tx * U.ty);
  return textureSampleLevel(src, linear, q / dims, 0.0);
}`;

export default {
  name: 'effect/shear',
  effects: {
    // ["shear", { skew: [ax, ay], origin: [x, y] }]
    //   skew    degrees, the shape system's skew: ax slides every row sideways by tan(ax) px per px below the origin
    //           (negative leans the tops right: an italic), ay slides every column down by tan(ay) px per px right of
    //           the origin (negative climbs to the right: a rising baseline); |ax|, |ay| <= 60
    //   origin  px: the row and the column that do not move (the italic's top line, the word's first stem)
    shear(graph, src, { skew = [0, 0], origin = [0, 0] } = {}) {
      if (!screenPass) throw new Error('shear: needs WebGPU (post.js did not load here)');
      const sk = Array.isArray(skew) ? skew : [skew, 0];
      if (sk.length !== 2 || !sk.every((v) => Number.isFinite(v) && Math.abs(v) <= 60))
        throw new Error(`shear: skew must be [ax, ay] in degrees, each within ±60, got ${JSON.stringify(skew)}`);
      if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite))
        throw new Error(`shear: origin must be [x, y] in px, got ${JSON.stringify(origin)}`);
      const tx = Math.tan(sk[0] * D2R), ty = Math.tan(sk[1] * D2R);
      if (Math.abs(1 - tx * ty) < 1e-3) throw new Error(`shear: skew ${JSON.stringify(sk)} flattens the source (1 - tan ax tan ay = 0)`);
      const out = graph.texture('shear', src);
      screenPass(graph, { name: 'shear', out, inputs: { src }, params: { tx, ty, origin: [origin[0], origin[1]] }, fs: FS });
      return out;
    },
  },
};
