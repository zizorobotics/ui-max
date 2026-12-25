// The bake: from the modelled pole to what the page turns live. Not a film: the LIGHT.
//
// The pole is a round thing under lamps that do not move. As it turns, the light on every point of the picture stays
// exactly as it is; only the enamel under it changes. So the path tracer renders the light once (the pole wearing one
// enamel all over, three times: black, gold, ivory; its cut-outs), and the page puts the helix and the stitches under
// that light itself, at any turn, any speed, either way (site/pole.js). A frame rebuilt this way is the path-traced
// frame to under half a step of the screen's 255 on the drum (measure/rebuild.py).
//
//   node projects/yascuts-pole/bake.mjs [--tier master|mobile] [--name 2160] [--spp 4096] [--now]
//                                       [--format jpeg] [--quality 95] [--only assemble] [--assets site/assets]
//   node projects/yascuts-pole/bake.mjs --from 2160 --shrink 2 --name 1080      a smaller set from a bake already rendered
// Renders into renders/bake-<name>/z1 (the whole pole) and z3 (the opening's close-up), then measure/assemble.py
// writes the page's pictures into --assets (why JPEG: its header) and this writes pole.json beside them (one entry per
// size, kept across runs). The renders wait for the card to be free (gpu-free.mjs) unless --now.
// The whole of it, both sizes the page offers:
//   node projects/yascuts-pole/bake.mjs && node projects/yascuts-pole/bake.mjs --from 2160 --shrink 2 --name 1080
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { METRICS, LIVE, FILM, INTRO_END, ENAMELS, stateAt } from './stage.js';
import { INTRO } from './site/timeline.js';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '../..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const tier = arg('tier', 'master'), scale = tier === 'mobile' ? 0.5 : 1;
const name = arg('name', String(Math.round(FILM.h * scale)));
const spp = +arg('spp', 4096), format = arg('format', 'jpeg'), quality = arg('quality', '95');
const from = arg('from', null), shrink = arg('shrink', '1');   // --from: another bake's renders, each picture a --shrink-th the size
const dir = join(HERE, 'renders', `bake-${from ?? name}`), assets = resolve(HERE, arg('assets', 'site/assets'));
// The caps stand still on the page (as a real pole's do: the cylinder turns between them), so their rivets are
// rendered where they will stay. 12°: one a little off the middle of the top collar, none dead centre.
const POSE = 12;
const CLOSE = INTRO.scale;

const run = (cmd, args, opts = {}) => { const r = spawnSync(cmd, args, { cwd: ROOT, stdio: opts.pipe ? ['ignore', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})`); return r; };
const render = (z, what, set, samples, slow) => run('node', ['projects/yas-y-background/render.mjs', '--sketch', 'projects/yascuts-pole', '--from', '0', '--to', '1',
  '--spp', '16', '--sub', String(Math.max(1, Math.round(samples / 16))), '--slow', String(slow), '--tier', tier,
  '--set', `yaw=${POSE},zk=${z},${set}`, '--out', join(dir, `z${z}`, what), '--name', what]);

const rendering = !from && arg('only', '') !== 'assemble';
if (rendering) {
  if (!has('now')) run('node', ['projects/yascuts-pole/gpu-free.mjs', '--below', '50', '--for', '20', '--max', '3600']);
  rmSync(dir, { recursive: true, force: true });
  for (const z of [1, CLOSE]) {
    const slow = z > 1 ? 100 : 60;                         // the close-up fills the frame with the pole: longer frames, longer rests
    ENAMELS.forEach((_, k) => render(z, `e${k}`, `flat=${k},tone=4`, spp, slow));
    render(z, 'cut', 'matte=1', 256, slow);
    render(z, 'drum', 'matte=2', 256, slow);
  }
}
if (!existsSync(join(dir, 'z1', 'e0', 'anim_000.png'))) throw new Error(`bake: no renders in ${dir}`);
// what the renders are OF (the model and the stage as they stand): written with them, read by assemble.py. A set made
// from renders already there keeps what was written when they were made.
const metaPath = join(dir, 'live.json');
if (rendering || !existsSync(metaPath)) writeFileSync(metaPath, JSON.stringify({ live: LIVE, rest: stateAt(INTRO_END).yaw, close: CLOSE, pose: POSE, spp }, null, 1) + '\n');
const meta = JSON.parse(readFileSync(metaPath, 'utf8'));

mkdirSync(assets, { recursive: true });
const made = JSON.parse(run('python', ['projects/yascuts-pole/measure/assemble.py', dir, assets, name, '--format', format, '--quality', quality, '--shrink', shrink], { pipe: true }).stdout.trim().split('\n').pop());
const jsonPath = join(assets, 'pole.json');
const prev = existsSync(jsonPath) ? JSON.parse(readFileSync(jsonPath, 'utf8')) : {};
const sizes = Object.fromEntries(Object.entries({ ...(prev.sizes ?? {}), [name]: { height: made.height, width: made.width, ...made.files } })
  .filter(([, s]) => s.black).sort((a, b) => a[1].height - b[1].height));   // (a film's entry, from the build before this one, is dropped)
const { fps, frames, ...shape } = METRICS;                  // the frame's shape and the pole's place in it; no film any more
writeFileSync(jsonPath, JSON.stringify({ ...shape, wall: made.wall, close: meta.close, pose: meta.pose, live: meta.live, sizes }, null, 2) + '\n');
const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
console.log(`bake ${name}: ${made.width}×${made.height}, ${meta.spp} samples a pass${from ? ` (from the ${from} renders, 1 / ${shrink})` : ''}, ${format} ${quality}, wall ${made.wall}\n`
  + `  the page loads ${mb(made.bytes.whole)} to stand, ${mb(made.bytes.close)} more for the intro's close-up (the still for a browser without WebGL: ${mb(made.bytes.still)})\n  ${jsonPath}`);
