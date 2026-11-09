// The inline hook rule becomes rule/path-birth with round 8's values. node toplugin.mjs <piece.json>
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
d.plugins = ['rule/path-birth'];
const s = d.systems.sand;
s.rules = s.rules.map((r) => {
  if (r.id !== 'hook') return r;
  const P = r.rule.params;
  return { id: 'hook', rule: 'pathBirth', pts: P.pts, n: P.n, up: [0, 0, 1], byArea: 1, edge: P.edge, depth: P.depth,
    along: P.along, across: P.across, voff: P.voff, vlo: P.vlo, vhi: P.vhi, vfloor: P.vfloor, fadeIn: P.fadeIn, fadeFloor: P.fadeFloor,
    spray: P.spray, reach: P.reach, sprayAlpha: P.speckA, haze: P.haze, hazeReach: P.hazeReach, hazeAlpha: P.hazeA,
    bias: P.bias, sprayDepth: P.sprayDepth, tailMax: P.tailMax, speed: 0 };
});
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log('ok', JSON.stringify(s.rules.find((r) => r.id === 'hook')).length);
