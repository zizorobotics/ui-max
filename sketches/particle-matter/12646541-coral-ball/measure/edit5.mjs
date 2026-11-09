// Round 5: an irregular blob (strong low-frequency lobes), the lamp from the left rather than from above.
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const s = d.systems.coral;
const fr = s.rules.find((r) => r.id === 'frill');
Object.assign(fr.rule.params, { radius: 0.65, lumps: 0.35, lumpFreq: 1.1 });
const w0 = fr.rule.wgsl;
fr.rule.wgsl = w0.replace('snoise3($d0 * 0.9 + R.offset.zxy) * R.lumps', 'snoise3($d0 * R.lumpFreq + R.offset.zxy) * R.lumps');
if (fr.rule.wgsl === w0) throw new Error('wgsl edit did not apply');
s.shadow.light = [-0.85, 0.35, 0.4];
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok');
