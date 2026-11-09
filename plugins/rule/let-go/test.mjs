// rule/let-go: the plugin's own test (node --test plugins/rule/let-go/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';
import { compileRules } from '../../../lib/engine/rules.js';

const rule = plugin.rules.letGo;

test('rule/let-go: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'rule/let-go'), []);
});

test('rule/let-go: an update-phase rule with no loops of its own', () => {
  assert.equal(rule.phase, 'update');
  assert.doesNotMatch(rule.wgsl, /\bfor\s*\(|\bwhile\b|\bloop\s*\{/);
});

test('rule/let-go: compiles gated on the held kind, switches the kind, and live changes keep the numbers', () => {
  const c = compileRules([{ rule: rule, id: 'sparks', only: 'shell', to: 1, share: 0.02, side: [1, -0.6, 0], cone: [-0.2, 0.6], gate: 0.8, tkick: -0.9 }], { kinds: ['shell', 'free'] });
  assert.ok(c.update && c.update.includes('p.kind == 0u'), 'gated on the held kind (only)');
  assert.match(c.update, /p\.kind = r0_to;/);
  const inst = c.instances[0];
  assert.equal(inst.values.to, 1);
  assert.equal(inst.values.gate, 0.8);
  assert.deepEqual([...inst.values.cone], [-0.2, 0.6]);
  inst.set({ share: 0.06, tkick: -0.2 });
  assert.equal(inst.values.share, 0.06);
  assert.equal(inst.values.tkick, -0.2);
  assert.throws(() => inst.set({ nope: 1 }), /has no param "nope"/);
});

// the release order, in JS: a grain goes when its tag falls under share × side weight; a rising share is a running total
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const goes = (tag, share, dot, cone = [-2, -1]) => tag < share * smooth(cone[0], cone[1], dot);
test('rule/let-go: a rising share lets go a running total, the side first', () => {
  const tags = Array.from({ length: 1000 }, (_, i) => (i * 0.618034) % 1);
  const count = (share, dot, cone) => tags.filter((t) => goes(t, share, dot, cone)).length;
  assert.ok(count(0.1, 0) < count(0.2, 0), 'more go as the share rises');
  assert.ok(tags.filter((t) => goes(t, 0.1, 0)).every((t) => goes(t, 0.2, 0)), 'every grain gone at 0.1 is gone at 0.2');
  assert.equal(count(0.5, -1), count(0.5, 1), 'the default cone lets go on every side alike');
  assert.ok(count(0.5, 0.9, [0.3, 0.9]) > 0 && count(0.5, 0.0, [0.3, 0.9]) === 0, 'a cone keeps the other side held');
});
