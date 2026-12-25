// Look-development stills: render each variant as one path-traced frame (one GPU capture at a time, paced) and lay
// them out on a labelled sheet.
//   node projects/yas-cuts-background/measure/stills.mjs <sheet-name> <label:k=v,k=v> [<label:k=v,...> ...]
//        [--spp 4] [--sub 16] [--slow 25]
// Each variant's k=v pairs are the piece's params (look, layout, at, w, exposure). Frames land in
// renders/stills/<sheet-name>/<label>/anim_000.png and the sheet in measure/<sheet-name>.png.
import { spawnSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
// --sketch: another hero built on the same renderer (Hero 3: projects/yas-market-background); its own renders/ and measure/
const ROOT = resolve(opt('sketch', join(HERE, '..')));
const spp = opt('spp', '4'), sub = opt('sub', '16'), slow = opt('slow', '25');
const [name, ...variants] = args;
const render = join(ROOT, '..', 'yas-y-background', 'render.mjs');
const tiles = [];
for (const v of variants) {
  const [label, set] = v.split(':');
  const out = join(ROOT, 'renders', 'stills', name, label);
  const r = spawnSync('node', [render, '--sketch', ROOT, '--from', '0', '--to', '1', '--spp', spp, '--sub', sub, '--slow', slow,
    '--set', set, '--out', out, '--name', label], { stdio: 'inherit' });
  if (r.status !== 0) { console.error(`stills: ${label} failed`); process.exit(1); }
  tiles.push(`${label}:${join(out, 'anim_000.png')}`);
}
const sheet = join(ROOT, 'measure', `${name}.png`);
const s = spawnSync('python', [join(ROOT, '..', 'yas-y-background', 'measure', 'sheet.py'), sheet, String(Math.min(2, tiles.length)), ...tiles], { stdio: 'inherit' });
console.log(s.status === 0 ? `stills: ${sheet}` : 'stills: sheet failed');
