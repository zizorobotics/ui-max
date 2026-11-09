// The inline frill rule becomes rule/frilled-skin with round 7's values. node toplugin.mjs <piece.json>
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
d.plugins = ['rule/frilled-skin'];
const s = d.systems.coral;
s.rules = s.rules.map((r) => {
  if (r.id !== 'frill') return r;
  const P = r.rule.params;
  return { id: 'frill', rule: 'frilledSkin', center: P.center, axis: [0, 1, 0], radius: P.radius, amp: P.amp, freq: P.freq, offset: P.offset,
    speed: P.speed, turn: P.turn, octaves: 4, warp: P.warp, warpFreq: P.warpFreq, lumps: P.lumps, lumpFreq: P.lumpFreq,
    fill: P.fill, fillPow: P.fillPow, core: P.core, thick: P.thick };
});
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok', JSON.stringify(s.rules[0]));
