// Pack a JS object of numbers / vectors into a WGSL uniform struct, following WGSL's uniform
// layout rules (f32 align 4, vec2 align 8, vec3/vec4 align 16, struct size a multiple of 16).
//   const P = packParams({ amount: 0.5, tint: [1, 0.8, 0.6], dir: [1, 0] });
//   P.struct('Params')  →  "struct Params { amount: f32, tint: vec3f, dir: vec2f, }"
//   P.write(slice.f32, values)   // values may override any field
// Field order is declaration order; booleans become 0/1; integers are f32 unless named with an 'i_' or 'u_' prefix.

import { alignTo } from './math.js';

export function packParams(spec) {
  const fields = [];
  let offset = 0;
  for (const [name, v] of Object.entries(spec)) {
    const n = Array.isArray(v) ? v.length : 1;
    if (n < 1 || n > 4) throw new Error(`param ${name}: vectors are 1..4 numbers`);
    const align = n === 1 ? 4 : n === 2 ? 8 : 16, size = n === 3 ? 12 : n * 4;
    offset = alignTo(offset, align);
    const type = n === 1 ? (name.startsWith('u_') ? 'u32' : name.startsWith('i_') ? 'i32' : 'f32') : `vec${n}f`;
    fields.push({ name, n, offset, type });
    offset += size;
  }
  if (!fields.length) { fields.push({ name: '_pad', n: 1, offset: 0, type: 'f32' }); offset = 4; }   // WGSL structs need a member
  const size = Math.max(16, alignTo(offset, 16));
  return {
    fields, size,
    struct(typeName = 'Params') { return `struct ${typeName} { ${fields.map((f) => `${f.name}: ${f.type}`).join(', ')} };`; },
    write(f32, values = spec, u32 = new Uint32Array(f32.buffer, f32.byteOffset, f32.length)) {
      for (const f of fields) {
        const v = values[f.name] ?? spec[f.name];
        const i = f.offset / 4;
        if (f.n === 1) { if (f.type === 'f32') f32[i] = typeof v === 'boolean' ? (v ? 1 : 0) : +v; else u32[i] = v >>> 0; }
        else for (let k = 0; k < f.n; k++) f32[i + k] = v[k];
      }
    },
  };
}
