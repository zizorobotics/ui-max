// The web encode of a rendered loop: two-pass H.264 at the site's budget (the star it replaces is 1.16 Mb/s, 2.9 MB for
// 20 s), no audio, fast start, a keyframe every 2 s, and a poster JPG from frame 0 (the hard Y, the loop's first frame).
//   node projects/yas-y-background/encode.mjs [--in renders/clip64] [--out ../../sites/yas-portfolio/public/assets]
//                                             [--name yas-y-background] [--kbps 1300]
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync, unlinkSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const src = resolve(HERE, arg('in', 'renders/clip64'));
const out = resolve(HERE, arg('out', '../../sites/yas-portfolio/public/assets'));
const name = arg('name', 'yas-y-background'), kbps = +arg('kbps', 1300);
// --aq 3: x264's adaptive quantisation biased to dark flat areas (Hero 2's brown room banded in vertical steps at the
// default mode at this bitrate; the rendered frames are smooth)
const aq = arg('aq', null);
mkdirSync(out, { recursive: true });
const frames = join(src, 'anim_%03d.png');
const log = join(src, 'x264-pass');
const common = ['-y', '-loglevel', 'error', '-framerate', '30', '-start_number', '0', '-i', frames, '-an',
  '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-b:v', `${kbps}k`,
  '-g', '60', '-passlogfile', log, ...(aq ? ['-x264-params', `aq-mode=${aq}`] : [])];
const run = (args) => { const r = spawnSync('ffmpeg', args, { stdio: 'inherit' }); if (r.status !== 0) throw new Error(`ffmpeg failed: ${args.join(' ')}`); };
const mp4 = join(out, `${name}.mp4`), poster = join(out, `${name}-poster.jpg`);
run([...common, '-pass', '1', '-f', 'null', '-']);
run([...common, '-pass', '2', '-movflags', '+faststart', mp4]);
run(['-y', '-loglevel', 'error', '-i', join(src, 'anim_000.png'), '-q:v', '3', poster]);
// --still N: a second picture, `${name}-still.jpg`, from frame N (Hero 2: its frame 0 is a one-pixel line, so the
// picture shown when the film does not play is a frame where the bar is whole)
const stillAt = arg('still', null);
if (stillAt !== null) run(['-y', '-loglevel', 'error', '-i', join(src, `anim_${String(+stillAt).padStart(3, '0')}.png`), '-q:v', '3', join(out, `${name}-still.jpg`)]);
for (const f of readdirSync(src)) if (f.startsWith('x264-pass')) unlinkSync(join(src, f));
console.log(`encode: ${mp4} ${(statSync(mp4).size / 1e6).toFixed(2)} MB; ${poster} ${(statSync(poster).size / 1e3).toFixed(0)} kB`);
