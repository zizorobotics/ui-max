// Round 7: the late centre path moved up and right, the late ball bigger. node edit7.mjs <piece.json>
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.sparks;
const C = [[0, [0.116, -0.032, 0]], [0.1, [0.122, -0.063, 0]], [0.2, [0.074, -0.122, 0]], [0.3, [-0.042, -0.169, 0]], [0.4, [-0.275, -0.127, 0]],
  [0.5, [-0.42, 0.02, 0]], [0.6, [-0.33, 0.22, 0]], [0.65, [-0.22, 0.28, 0]], [0.7, [-0.22, 0.27, 0]], [0.8, [-0.24, 0.24, 0]], [0.9, [-0.25, 0.2, 0]], [1, [-0.15, 0.2, 0]]];
const loopSeconds = d.loop / d.fps;
const drift = [];
for (let i = 0; i < C.length - 1; i++) {
  const [t0, a] = C[i], [t1, b] = C[i + 1];
  const dt = (t1 - t0) * loopSeconds;
  drift.push([t0, [(b[0] - a[0]) / dt, (b[1] - a[1]) / dt, 0].map((v) => Math.round(v * 1000) / 1000)]);
}
drift.push([1, drift[drift.length - 1][1]]);
const keys = () => ({ driver: 'keys', interp: 'linear', keys: JSON.parse(JSON.stringify(C)) });
for (const r of s.rules) {
  if (r.center) r.center = keys();
  if (r.rule === 'attract') r.point = keys();
  if (r.id === 'spin') r.drift = { driver: 'keys', interp: 'step', keys: drift };
  if (r.id === 'hold' || r.id === 'regather') r.shapes[2].size = [1.75, 1.6, 1.6];
}
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('drift', JSON.stringify(drift));
