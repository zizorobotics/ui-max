// rule/path-birth: the plugin's own test (node --test plugins/rule/path-birth/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';
import { compileRules } from '../../../lib/engine/rules.js';

const rule = plugin.rules.pathBirth;

test('rule/path-birth: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'rule/path-birth'), []);
});

test('rule/path-birth: an emit-phase rule whose loops are bounded by a constant', () => {
  assert.equal(rule.phase, 'emit');
  const loops = rule.wgsl.match(/for \(var \$k = 0u; \$k < (\d+)u; \$k\+\+\)/g) ?? [];
  assert.equal(loops.length, 2);
  assert.doesNotMatch(rule.wgsl, /\bwhile\b|\bloop\s*\{/);
});

test('rule/path-birth: compiles with pts as a vec4 list, and live changes keep the numbers', () => {
  const pts = [-1, 0.5, 0, 0.3, 0, 0.4, 0, 0.3, 0.6, 0, 0, 0.2, 0.8, -0.6, 0, 0.1];
  const c = compileRules([{ rule: rule, id: 'throw', pts, n: 4, spray: 0.05, haze: 0.08, along: 1.2 }]);
  assert.ok(c.emit && c.emit.includes('fbm3('), 'veins read at birth');
  const inst = c.instances[0];
  const p = inst.params.find((q) => q.name === 'pts');
  assert.ok(p.vec4list && p.slots === 16, 'pts: a vec4 slot for each of 16 points (the default reserves them)');
  assert.deepEqual([...inst.values.pts].slice(0, pts.length), pts);
  assert.ok([...inst.values.pts].slice(pts.length).every((v) => v === 0), 'unused points stay zero');
  inst.set({ spray: 0.1, reach: 0.4 });
  assert.equal(inst.values.spray, 0.1);
  assert.equal(inst.values.reach, 0.4);
  assert.throws(() => inst.set({ nope: 1 }), /has no param "nope"/);
});

// the pick along the path, in JS: by area the grains per unit area stay even where the band widens
test('rule/path-birth: by area, a wider segment gets more grains in proportion', () => {
  const pts = [[0, 0, 0, 0.1], [1, 0, 0, 0.1], [2, 0, 0, 0.3]];
  const wts = (byArea) => pts.slice(0, -1).map((a, i) => { const b = pts[i + 1]; return Math.hypot(b[0] - a[0], b[1] - a[1]) * (byArea ? (a[3] + b[3]) / 2 : 1); });
  const [w0, w1] = wts(1);
  assert.ok(Math.abs(w1 / w0 - 2) < 1e-9, 'twice the mean width: twice the grains');
  const [u0, u1] = wts(0);
  assert.equal(u0, u1, 'by length: equal lengths, equal grains');
});
