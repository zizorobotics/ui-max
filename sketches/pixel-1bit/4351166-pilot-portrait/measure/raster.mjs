// Rasterize one pixels system of a piece exactly as the engine does (lib/engine/pixels.js, its pure part, in node) and
// compare it with the cells in measure/art.npy (uint8, 1 = white). Prints the art pixels that differ; writes
// measure/raster.npy (what the document paints, 1 = white) so a script can compute the breaks against it.
// usage: node <piece>/measure/raster.mjs <piece folder> [system name] [--sprite 0]
// Generalised from sketches/pixel-1bit/4351174-woven-rug/measure/raster.mjs (pixel-craft-2, 2026-11-09): the slots are
// mapped to white or black by the luma of the system's ink and paper and the document's background, so it serves white
// on black and black on white alike.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
globalThis.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
globalThis.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
globalThis.GPUMapMode ??= { READ: 1, WRITE: 2 };
const { buildPixels } = await import('../../../../lib/engine/pixels.js');

const args = process.argv.slice(2);
const piece = resolve(args[0]);
const doc = JSON.parse(readFileSync(join(piece, 'piece.json'), 'utf8'));
const name = args[1] && !args[1].startsWith('--') ? args[1] : Object.keys(doc.systems)[0];
const si = args.indexOf('--sprite');
const spriteIndex = si >= 0 ? +args[si + 1] : 0;
const sys = doc.systems[name];
const built = buildPixels(sys);
const s = built.sprites[spriteIndex];

const luma = (hex) => { const h = hex.replace('#', ''); const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const white = (hex) => (luma(hex) >= 0.5 ? 1 : 0);
const bg = doc.background ? (doc.background.reduce((a, b) => a + b, 0) / 3 >= 0.5 ? 1 : 0) : 0;
const slotWhite = [bg, white(sys.ink ?? '#000000'), white(sys.paper ?? '#ffffff')];

const buf = readFileSync(join(piece, 'measure', 'art.npy'));
const hlen = buf.readUInt16LE(8);
const header = buf.subarray(10, 10 + hlen).toString('latin1');
const shape = /'shape': \((\d+), (\d+)\)/.exec(header);
const ny = +shape[1], nx = +shape[2];
const art = buf.subarray(10 + hlen);

let differ = 0, inkMiss = 0, inkExtra = 0;
const out = Buffer.alloc(nx * ny);
for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
  const gx = x - s.x0, gy = y - s.y0;
  let v = bg;
  if (gx >= 0 && gy >= 0 && gx < s.w && gy < s.h) { const slot = s.frames[0][gy * s.w + gx]; if (slot > 0 && slot < 3) v = slotWhite[slot]; }
  out[y * nx + x] = v;
  if (v !== art[y * nx + x]) { differ++; if (v === 1) inkExtra++; else inkMiss++; }
}
const npyHeader = (h, w) => {
  let d = `{'descr': '|u1', 'fortran_order': False, 'shape': (${h}, ${w}), }`;
  const pad = 64 - ((10 + d.length + 1) % 64);
  d += ' '.repeat(pad % 64) + '\n';
  const b = Buffer.alloc(10);
  b.write('\x93NUMPY', 0, 'latin1'); b[6] = 1; b[7] = 0; b.writeUInt16LE(d.length, 8);
  return Buffer.concat([b, Buffer.from(d, 'latin1')]);
};
writeFileSync(join(piece, 'measure', 'raster.npy'), Buffer.concat([npyHeader(ny, nx), out]));
console.log(JSON.stringify({ system: name, sprite: [s.w, s.h, s.x0, s.y0], art: [nx, ny], art_pixels_differ: differ, white_where_black: inkExtra, black_where_white: inkMiss }));
