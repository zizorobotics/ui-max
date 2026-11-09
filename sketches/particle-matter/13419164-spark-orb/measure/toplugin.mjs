// The two inline release rules (sparkle, peel) become rule/let-go instances. node toplugin.mjs <piece.json>
import fs from 'node:fs';
const f = process.argv[2];
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
d.plugins = ['rule/let-go'];
const s = d.systems.sparks;
s.rules = s.rules.map((r) => {
  if (r.id !== 'sparkle' && r.id !== 'peel') return r;
  const out = { id: r.id, rule: 'letGo', only: 'shell' };
  const P = r.rule.params;
  for (const k of ['center', 'share', 'side', 'cone', 'gate', 'to', 'kick', 'tkick', 'grow', 'bright']) out[k] = P[k];
  out.axis = [0, 0, 1];
  for (const [k, v] of Object.entries(r)) if (!['id', 'rule'].includes(k)) out[k] = v;
  return out;
});
fs.writeFileSync(f, JSON.stringify(d, null, 2));
console.log(s.rules.filter((r) => r.rule === 'letGo').map((r) => r.id + ' to ' + r.to + ' gate ' + r.gate).join('; '));
