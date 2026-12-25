// Captures every yascuts-v1 piece's loop, one after another (capture.mjs takes the GPU lock each time).
//   node projects/yascuts-v1/pieces/capture-all.mjs [name …]      names filter the list (wordmark, scissors, why, cube, pole, tags)
import { spawnSync } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const P = 'projects/yascuts-v1/pieces';
const only = process.argv.slice(2);
const want = (n) => !only.length || only.includes(n);

const jobs = [];
if (want('wordmark')) jobs.push([`${P}/wordmark`, '0:60']);
if (want('scissors')) jobs.push([`${P}/scissors`, '0:60']);
if (want('why')) jobs.push([`${P}/why`, '0:60']);
if (want('cube')) for (const k of [0, 1, 2]) jobs.push([`${P}/cube`, '0:48', '--param', `kind=${k}`, '--out', `${P}/cube/renders-${k}`]);
if (want('pole')) jobs.push([`${P}/pole`, '0:20']);
if (want('spray')) jobs.push([`${P}/spray`, '0:36']);
if (want('sign')) jobs.push([`${P}/sign`, '0:40']);
if (want('shears')) {
  // whole, then the near half alone: pack.py cuts the whole picture by that half's outline
  jobs.push([`${P}/shears`, '0:21']);
  jobs.push([`${P}/shears`, '0:21', '--param', 'only=1', '--out', `${P}/shears/renders-near`]);
}
if (want('tags')) {
  for (const d of readdirSync(join(here, 'tags'), { withFileTypes: true })) {
    if (d.isDirectory() && existsSync(join(here, 'tags', d.name, 'piece.json'))) jobs.push([`${P}/tags/${d.name}`, '0:20']);
  }
}

let failed = 0;
for (const [dir, frames, ...rest] of jobs) {
  const r = spawnSync(process.execPath, ['tools/capture.mjs', dir, '--frames', frames, ...rest], { cwd: root, encoding: 'utf8' });
  const last = (r.stdout || '').trim().split('\n').filter((l) => /frames in/.test(l)).pop() || (r.stderr || '').trim().split('\n').pop() || '';
  console.log(`${r.status === 0 ? 'ok  ' : 'FAIL'} ${dir} ${rest.join(' ')}  ${last.replace(/; gpu ms.*/, '').trim()}`);
  if (r.status !== 0) { failed++; console.log((r.stdout || '').split('\n').slice(-6).join('\n')); }
}
console.log(`${jobs.length - failed} of ${jobs.length} captured`);
process.exit(failed ? 1 : 0);
