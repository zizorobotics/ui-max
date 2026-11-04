// GPU exclusive prefix sum over u32 arrays: the primitive behind counting sorts (the neighbour grid,
// depth-ordered drawing) and stream compaction. Work is split into blocks of 1024 (256 threads × 4
// elements), each block is scanned in workgroup memory, the block totals are scanned recursively
// (1024 → 1M → 1G elements in 1, 2, 3 levels), then the block offsets are added back.
//   const scan = new Scan(engine, { n: cells, label });
//   scan.run(graph, { src: countsBuffer, srcOffset, dst: startsBuffer, dstOffset });   // dst[i] = Σ src[0..i)
// src and dst may be regions of the same buffer as long as they don't overlap (offsets multiples of 256).

import { Buffer, BufferUsage as B, makeBindGroup } from './resources.js';

const WG = 256, BLOCK = WG * 4;

// every array is bound whole and its data starts G words in (a guard header; see particles.js)
const WGSL = /* wgsl */ `
struct Params { n: u32, _a: u32, _b: u32, _c: u32 };
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<storage, read_write> sums: array<u32>;
@group(0) @binding(3) var<uniform> P: Params;
var<workgroup> tmp: array<u32, ${WG}>;
const G: u32 = 64u;

// one block: exclusive scan of 1024 elements, block total to sums[block]
@compute @workgroup_size(${WG}) fn scan_block(@builtin(local_invocation_id) lid: vec3u, @builtin(workgroup_id) wid: vec3u) {
  let base = wid.x * ${BLOCK}u + lid.x * 4u;
  var v0 = 0u; var v1 = 0u; var v2 = 0u; var v3 = 0u;
  if (base < P.n) { v0 = src[G + base]; }
  if (base + 1u < P.n) { v1 = src[G + base + 1u]; }
  if (base + 2u < P.n) { v2 = src[G + base + 2u]; }
  if (base + 3u < P.n) { v3 = src[G + base + 3u]; }
  let s1 = v0; let s2 = s1 + v1; let s3 = s2 + v2; let s4 = s3 + v3;
  tmp[lid.x] = s4;
  workgroupBarrier();
  // Hillis–Steele inclusive scan across the workgroup
  for (var off = 1u; off < ${WG}u; off = off << 1u) {
    var t = 0u;
    if (lid.x >= off) { t = tmp[lid.x - off]; }
    workgroupBarrier();
    tmp[lid.x] = tmp[lid.x] + t;
    workgroupBarrier();
  }
  let excl = tmp[lid.x] - s4;
  if (base < P.n) { dst[G + base] = excl; }
  if (base + 1u < P.n) { dst[G + base + 1u] = excl + s1; }
  if (base + 2u < P.n) { dst[G + base + 2u] = excl + s2; }
  if (base + 3u < P.n) { dst[G + base + 3u] = excl + s3; }
  if (lid.x == ${WG - 1}u) { sums[G + wid.x] = tmp[${WG - 1}u]; }
}
// add the scanned block totals back (sums here is the scanned totals)
@compute @workgroup_size(${WG}) fn add_offsets(@builtin(local_invocation_id) lid: vec3u, @builtin(workgroup_id) wid: vec3u) {
  let base = wid.x * ${BLOCK}u + lid.x * 4u;
  let off = sums[G + wid.x];
  if (base < P.n) { dst[G + base] = dst[G + base] + off; }
  if (base + 1u < P.n) { dst[G + base + 1u] = dst[G + base + 1u] + off; }
  if (base + 2u < P.n) { dst[G + base + 2u] = dst[G + base + 2u] + off; }
  if (base + 3u < P.n) { dst[G + base + 3u] = dst[G + base + 3u] + off; }
}
`;

export class Scan {
  constructor(engine, { n, label = 'scan' }) {
    this.engine = engine; this.n = n; this.label = label;
    // one pair of buffers per level: the block totals and their scan
    this.levels = [];
    let count = n;
    while (true) {
      const blocks = Math.ceil(count / BLOCK);
      // 256 unused bytes lead each buffer: on this machine stray words land at the start of small buffers
      this.levels.push({ n: count, blocks, bytes: Math.max(4, blocks * 4),
        sums: new Buffer(engine, { label: `${label}/sums${this.levels.length}`, size: 256 + Math.max(4, blocks * 4), usage: B.STORAGE | B.COPY_SRC | B.COPY_DST }),
        scanned: new Buffer(engine, { label: `${label}/scanned${this.levels.length}`, size: 256 + Math.max(4, blocks * 4), usage: B.STORAGE | B.COPY_SRC | B.COPY_DST }) });
      if (blocks <= 1) break;
      count = blocks;
    }
    this.layout = engine.layouts.get([{ buffer: 'read-only-storage' }, { buffer: 'storage' }, { buffer: 'storage' }, { buffer: 'uniform', dynamic: true, minSize: 16 }], 'scan');
    this.module = null;
  }
  pipeline(entry) {
    return this.engine.shaders.computePipeline({ label: `scan/${entry}`, src: WGSL, entry, layouts: [this.layout] });
  }
  // bind groups for one (src, dst) pair, cached: the same scan runs every frame on the same buffers
  bindGroups({ src, srcOffset, dst, dstOffset }) {
    const e = this.engine, lv = this.levels;
    const sg = src.gpu ?? src, dg = dst.gpu ?? dst;
    const c = this._cache;
    if (c && c.sg === sg && c.dg === dg && c.srcOffset === srcOffset && c.dstOffset === dstOffset && c.gen === e.bindGeneration) return c;
    // every buffer is bound whole (offset 0): the shader indexes past the 64-word guard itself
    const bgs = [], addBgs = [];
    const whole = (b) => ({ buffer: b.gpu, offset: 0, size: b.size });
    for (let i = 0; i < lv.length; i++) {
      const L = lv[i];
      const s = i === 0 ? { buffer: sg, offset: srcOffset, size: 256 + L.n * 4 } : whole(lv[i - 1].sums);
      const d = i === 0 ? { buffer: dg, offset: dstOffset, size: 256 + L.n * 4 } : whole(lv[i - 1].scanned);
      bgs.push(makeBindGroup(e, this.layout, [s, d, whole(L.sums), { buffer: e.uniforms.buf, offset: 0, size: 16 }], `${this.label}/L${i}`));
    }
    // the add pass needs the scanned sums of the level above
    for (let i = 0; i < lv.length - 1; i++) {
      const L = lv[i];
      const d = i === 0 ? { buffer: dg, offset: dstOffset, size: 256 + L.n * 4 } : whole(lv[i - 1].scanned);
      addBgs.push(makeBindGroup(e, this.layout, [whole(L.sums), d, whole(lv[i].scanned), { buffer: e.uniforms.buf, offset: 0, size: 16 }], `${this.label}/add${i}`));
    }
    return (this._cache = { sg, dg, srcOffset, dstOffset, gen: e.bindGeneration, bgs, addBgs });
  }
  // declare the passes on the graph (one compute pass; several dispatches)
  run(graph, { src, srcOffset = 0, dst, dstOffset = 0 }) {
    const e = this.engine;
    const lv = this.levels;
    // uniform slices: one per level (n), allocated now, bound by dynamic offset
    const slices = lv.map((L) => { const u = e.uniform(16); u.u32[0] = L.n; return u; });
    const { bgs, addBgs } = this.bindGroups({ src, srcOffset, dst, dstOffset });
    graph.compute(`${this.label}`, { sideEffects: true }, (pass) => {
      const scanP = this.pipeline('scan_block'), addP = this.pipeline('add_offsets');
      // down: scan every level (level i scans the block totals of level i-1)
      for (let i = 0; i < lv.length; i++) { pass.setPipeline(scanP); pass.setBindGroup(0, bgs[i], [slices[i].offset]); pass.dispatchWorkgroups(lv[i].blocks); }
      // up: add the offsets back, top level first
      for (let i = lv.length - 2; i >= 0; i--) { pass.setPipeline(addP); pass.setBindGroup(0, addBgs[i], [slices[i].offset]); pass.dispatchWorkgroups(lv[i].blocks); }
    });
  }
  destroy() { for (const L of this.levels) { L.sums.destroy(); L.scanned.destroy(); } }
}
