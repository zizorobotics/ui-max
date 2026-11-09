// Round 7: the spray's tail clamped (grains near the camera drew a spike), the band's underside lobe, lumpier veins,
// a wider hazy start, fewer grains.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.sand;
const px = [[35, 100, 30], [95, 108, 35], [150, 123, 45], [200, 132, 48], [250, 145, 60], [300, 135, 45], [345, 132, 35],
  [378, 160, 33], [398, 195, 28], [402, 230, 24], [408, 260, 18], [416, 285, 8]];
const k = 134.4, W = d.width / 2, H = d.height / 2;
const pts = px.map(([x, y, w]) => [(x - W) / k, -(y - H) / k, 0, w / k]);
const cdf = [0];
for (let i = 0; i < pts.length - 1; i++) {
  const [a, b] = [pts[i], pts[i + 1]];
  cdf.push(cdf[i] + Math.hypot(b[0] - a[0], b[1] - a[1]) * (a[3] + b[3]) / 2);
}
const tot = cdf[cdf.length - 1];
const cdfN = cdf.map((v) => Math.round((v / tot) * 1e5) / 1e5);
while (cdfN.length % 4) cdfN.push(1);
s.emitters[0].emit = 450000;
const hook = s.rules.find((r) => r.id === 'hook');
Object.assign(hook.rule.params, { pts: pts.flat().map((v) => Math.round(v * 1e4) / 1e4), cdf: cdfN, along: 1.2, across: 1.5, vlo: 0.05, vhi: 0.3, tailMax: 4 });
const w0 = hook.rule.wgsl;
hook.rule.wgsl = w0
  .replace('$rad = $q.w + R.reach * -log(max($h2.y, 1e-6));', '$rad = $q.w + R.reach * min(-log(max($h2.y, 1e-6)), R.tailMax);')
  .replace('$rad = $q.w + R.hazeReach * -log(max($h2.y, 1e-6));', '$rad = $q.w + R.hazeReach * min(-log(max($h2.y, 1e-6)), R.tailMax);');
if (hook.rule.wgsl === w0 || !hook.rule.wgsl.includes('R.hazeReach * min(')) throw new Error('wgsl edit did not apply');
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok cdf', JSON.stringify(cdfN));
