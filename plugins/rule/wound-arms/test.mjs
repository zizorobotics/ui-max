// rule/wound-arms: the plugin's own test (node --test plugins/rule/wound-arms/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';
import { compileRules } from '../../../lib/engine/rules.js';

const rule = plugin.rules.woundArms;

test('rule/wound-arms: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'rule/wound-arms'), []);
});

test('rule/wound-arms: an emit-phase rule with no loops of its own', () => {
  assert.equal(rule.phase, 'emit');
  assert.doesNotMatch(rule.wgsl, /\bfor\s*\(|\bwhile\b|\bloop\s*\{/);
});

test('rule/wound-arms: the composer compiles it into the emit code, and live changes keep the numbers', () => {
  const c = compileRules([{ rule: rule, id: 'arms', axis: [0, -1, 0], wind: 2, fall: 0.55, thick: 0.025, keep: 0.35 }]);
  assert.ok(c.emit && c.emit.includes('fbm3('), 'the wound pattern is read at birth');
  assert.match(c.emit, /atan2\(/);
  const inst = c.instances[0];
  assert.equal(inst.values.wind, 2);
  assert.equal(inst.values.fall, 0.55);
  assert.deepEqual([...inst.values.axis], [0, -1, 0]);
  inst.set({ wind: 3.5, floor: 0.1 });
  assert.equal(inst.values.wind, 3.5);
  assert.equal(inst.values.floor, 0.1);
  assert.throws(() => inst.set({ nope: 1 }), /has no param "nope"/);
});

// the closed form the WGSL uses, in JS: a grain at radius r and angle th reads the pattern at th - wind / max(r, rmin);
// two grains on one trailing arm (same pattern angle) sit further round the disc the closer they are to the centre
test('rule/wound-arms: trailing arms (inner grains have turned further)', () => {
  const wind = 2, rmin = 0.12;
  const back = (r, th) => th - wind / Math.max(r, rmin);
  // the pattern angle 0 is found at th = wind / r: larger for smaller r (turned further), smaller further out
  const thAt = (r) => wind / Math.max(r, rmin);
  assert.ok(thAt(0.3) > thAt(0.6) && thAt(0.6) > thAt(1.0));
  assert.ok(Math.abs(back(0.3, thAt(0.3))) < 1e-12 && Math.abs(back(0.9, thAt(0.9))) < 1e-12);
  assert.equal(thAt(0.05), thAt(0.12), 'the core stops winding below rmin');
});
