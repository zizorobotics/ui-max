// Render a stretch of the loop path-traced, paced for the PC, and join it into a video.
//   node projects/yas-y-background/render.mjs [--from 0] [--to 600] [--spp 8] [--sub 8] [--slow 30] [--tier master]
//                                             [--out projects/yas-y-background/renders/clip] [--name clip]
// Each animation frame A is `sub` engine frames of `spp` samples (sub × spp samples per pixel); the frames before
// --from are simulated without tracing (the piece's `start` parameter). Only each frame's last batch is read back.
// --slow is the gap (ms) the runner leaves between engine frames: at ~22 ms of tracing per engine frame, 30 ms keeps the
// GPU near half load (the PC rule: under ~80 %).
import { capture } from '../../tools/capture.mjs';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, unlinkSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const from = +arg('from', 0), to = +arg('to', 600), spp = +arg('spp', 8), sub = +arg('sub', 8), slow = +arg('slow', 30);
// --sketch: another piece built on this renderer (Hero 2: projects/yas-cuts-background); --set k=v,k=v: its own params
const sketch = resolve(arg('sketch', HERE));
const extra = Object.fromEntries((arg('set', '') || '').split(',').filter(Boolean).map((kv) => { const [k, v] = kv.split('='); return [k, +v]; }));
const out = resolve(arg('out', join(sketch, 'renders', 'clip'))), name = arg('name', 'clip'), tier = arg('tier', 'master');
const frames = [];
for (let A = from; A < to; A++) frames.push(from + (A - from + 1) * sub - 1);
// capture reads its page flags from the command line
process.argv.push('--flags', `slow=${slow}`);
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/^(frame|anim)_\d+\.png$/.test(f)) unlinkSync(join(out, f));
console.log(`render: frames ${from}–${to - 1} at ${spp * sub} spp (${frames.length} frames, ${frames.at(-1) + 1} engine frames), slow ${slow} ms`);
const t0 = Date.now();
const r = await capture({ sketch, frames, tier, params: { start: from, spp, sub, pt: 1, ...extra }, outDir: out });
console.log(`render: ${((Date.now() - t0) / 60000).toFixed(1)} min`);
// engine-frame names → animation-frame names, then the video
frames.forEach((f, k) => {
  const src = join(out, `frame_${String(f).padStart(3, '0')}.png`);
  if (existsSync(src)) renameSync(src, join(out, `anim_${String(from + k).padStart(3, '0')}.png`));
});
for (const f of ['render.gif']) { try { unlinkSync(join(out, f)); } catch {} }
const mp4 = join(out, `${name}.mp4`);
const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-start_number', String(from), '-i', join(out, 'anim_%03d.png'),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'slow', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
console.log(ff.status === 0 ? `render: ${mp4}` : 'render: ffmpeg failed');
if (r.errors?.length) process.exitCode = 1;
