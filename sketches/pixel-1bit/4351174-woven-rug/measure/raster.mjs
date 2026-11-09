// Rasterize the rug sprite of piece.json exactly as the pixels system does (lib/engine/pixels.js, pure part, in node)
// and compare its art pixels with measure/art.npy (1 = white). Prints the count of art pixels that differ.
// usage: node sketches/pixel-1bit/4351174-woven-rug/measure/raster.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
// the engine's modules name the WebGPU usage flags at load; node has none (as tests/unit/systems.test.mjs does)
globalThis.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
globalThis.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
globalThis.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
globalThis.GPUMapMode ??= { READ: 1, WRITE: 2 };
const { buildPixels } = await import('../../../../lib/engine/pixels.js');

const here = dirname(fileURLToPath(import.meta.url));
const doc = JSON.parse(readFileSync(join(here, '..', 'piece.json'), 'utf8'));
const sys = doc.systems.rug;
const built = buildPixels(sys);
const s = built.sprites[0];

// art.npy: a numpy v1 header then uint8 rows
const buf = readFileSync(join(here, 'art.npy'));
const hlen = buf.readUInt16LE(8);
const header = buf.subarray(10, 10 + hlen).toString('latin1');
const shape = /'shape': \((\d+), (\d+)\)/.exec(header);
const ny = +shape[1], nx = +shape[2];
const art = buf.subarray(10 + hlen);

// slot 1 = ink (white), 2 = paper (black), 0 = nothing (the white background shows)
let differ = 0, compared = 0;
const out = Buffer.alloc(nx * ny);
for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
  const gx = x - s.x0, gy = y - s.y0;
  let v = 1;   // background: white
  if (gx >= 0 && gy >= 0 && gx < s.w && gy < s.h) { const slot = s.frames[0][gy * s.w + gx]; if (slot === 2) v = 0; }
  out[y * nx + x] = v * 255;
  compared++;
  if (v !== art[y * nx + x]) differ++;
}
writeFileSync(join(here, 'raster.pgm'), Buffer.concat([Buffer.from(`P5\n${nx} ${ny}\n255\n`, 'latin1'), out]));
console.log(JSON.stringify({ sprite: [s.w, s.h, s.x0, s.y0], art: [nx, ny], art_pixels_differ: differ, compared }));
