// Writes recipes/xerox-print/thread-on-copy.json from this piece: its files under thread-on-copy/, the recipe block.
// Run: node sketches/xerox-print/3923764-via-crucis/measure/make_recipe.mjs
import fs from 'node:fs';
const piece = JSON.parse(fs.readFileSync('sketches/xerox-print/3923764-via-crucis/piece.json', 'utf8'));
const metrics = JSON.parse(fs.readFileSync('sketches/xerox-print/3923764-via-crucis/renders/metrics.json', 'utf8'));
const doc = JSON.parse(JSON.stringify(piece).replaceAll('"file:', '"file:thread-on-copy/'));
doc.name = 'thread-on-copy';
delete doc.derivedFrom;
const keep = ['overall', 'ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation', 'colour', 'grain', 'region'];
const m = {};
for (const k of keep) {
  const v = metrics[k];
  const x = typeof v === 'number' ? v : (v && typeof v.sim === 'number' ? v.sim : null);
  if (x != null) m[k] = Math.round(x * 1000) / 1000;
}
doc.recipe = {
  family: 'xerox-print',
  vibe: ['scan & relief', 'toner & grit'],
  origin: 'bot-made',
  by: 'scan-relief-1',
  reference: 'arena-3923764',
  note: "Thread on a photocopy on card (Maria Lai, Via Crucis di Ulassai, 1981). Two materials share one sheet and the piece keeps them apart by process: what the copier printed and what was sewn on afterwards. The white line work of the copy's dark field is traced to centre lines (tools/trace.py on the field with everything else set to its median: the piece's measure/prep.py) and split by measure/split.py: long, smooth, bright chains (and short very bright or very smooth pieces between crossings) are the loose thread; short and zigzagging chains are the printed stitches. The printed part goes into a master layer with the drawing's tones (a light margin band, a near-black field, broad feathered lighter washes and the vertical light streak, printed zigzags along both borders) and through ONE copyGeneration (random screen, cell 1.4, soften [0.7, 1.0], edge 1, grain 0.04) and a 0.6 blur (the scan): a velvety dark copy. The copy comes out 0.15-0.2 coverage lighter than its master, so the master is darker than the measured tones (field #0a0a0a for a scan reading 55) and the ink darker than the darkest field (#1d1d1d). The card is paper (tone #f4d29e, fibre 2.6 at scale 4, tooth 3: a cork-like grain, light falling off 27 % toward the top) with the scanner's white bed laid as an opaque white ink on its left and top edges. The sewn part lies on top: two beige satin rows (a 12 px band and a zigzag thread over it) and an outer grey zigzag as shape outlines with zigzag edges, the threads as 2.2 px strokes over a 3.6 px shadow offset (1.6, 2.2). The pencil date is written with the hand style on its measured boxes. soften.wgsl resamples the whole photo in display values; effect/scan-grain 0.045 is the scanner. Misses: the trace's split is rough (part of the bottom-right tangle prints as toner, a few printed dashes lie on top as thread), the satin rows are flat (no sparkle, no needle holes), the thread wisps on the card outside the copy are missing, and the signature is the base hand, not hers. To reuse on another copy with thread or lace: trace that reference's light line work, split it, and set the master's tones from its region means.",
  verified: '2026-11-09',
  metrics: m,
  rounds: 6,
  derivedFrom: 'telescope-copy',
  capture: { frames: '0' },
  comparer: 'region map (day 3)',
};
fs.writeFileSync('recipes/xerox-print/thread-on-copy.json', JSON.stringify(doc, null, 1) + '\n');
console.log('written', Object.keys(m).length, 'metrics', JSON.stringify(m));
