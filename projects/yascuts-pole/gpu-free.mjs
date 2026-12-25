// Wait until the graphics card is free, then exit 0: what a long render is queued behind, so it never piles onto
// somebody else's work on the card (a local model generating, another session's capture). It only READS the card's
// load (nvidia-smi); it touches nothing.
//   node projects/yascuts-pole/gpu-free.mjs [--below 35] [--for 90] [--max 21600] && node …the render…
// exit 0   the load stayed under `below` % for `for` seconds on end
// exit 3   it never did within `max` seconds: nothing should start
// exit 4   the card gave no reading: nothing should start blind
import { spawnSync } from 'node:child_process';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? +process.argv[i + 1] : d; };
const below = arg('below', 35), need = arg('for', 90), max = arg('max', 21600), step = 10;
const load = () => {
  const r = spawnSync('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'], { encoding: 'utf8' });
  const v = parseFloat(r.stdout);
  return Number.isFinite(v) ? v : null;
};

let quiet = 0, waited = 0, said = -Infinity;
for (;;) {
  const u = load();
  if (u === null) { console.log('gpu-free: no reading from the card; nothing started'); process.exit(4); }
  quiet = u < below ? quiet + step : 0;
  if (quiet >= need) { console.log(`gpu-free: the card is free (${u} %) after ${waited} s of waiting`); process.exit(0); }
  if (waited >= max) { console.log(`gpu-free: the card is still busy (${u} %) after ${waited} s; nothing started`); process.exit(3); }
  if (waited - said >= 600) { console.log(`gpu-free: ${u} % at ${waited} s, waiting for under ${below} %`); said = waited; }
  await new Promise((r) => setTimeout(r, step * 1000));
  waited += step;
}
