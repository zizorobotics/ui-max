// rule/sway: the plugin's own test (node --test plugins/rule/sway/test.mjs; `plugins check` runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';
import { compileRules } from '../../../lib/engine/rules.js';

test('rule/sway: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'rule/sway'), []);
});

test('rule/sway: the composer compiles it with its defaults and a live change keeps the numbers', () => {
  const c = compileRules([{ rule: plugin.rules.sway, id: 'sway', strength: 2 }]);
  assert.match(c.update, /sin\(/, 'the update code has the wave');
  assert.match(c.update, /normalize\(RP\[\d+u\]\.xyz\)/, 'R.dir became a uniform read');
  const inst = c.instances[0];
  assert.equal(inst.values.strength, 2);
  inst.set({ rate: 1.5 });
  assert.equal(inst.values.rate, 1.5);
  assert.throws(() => inst.set({ nope: 1 }), /has no param "nope"/);
});
