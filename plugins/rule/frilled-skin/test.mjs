// rule/frilled-skin: the plugin's own test (node --test plugins/rule/frilled-skin/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';
import { compileRules } from '../../../lib/engine/rules.js';

const rule = plugin.rules.frilledSkin;

test('rule/frilled-skin: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'rule/frilled-skin'), []);
});

test('rule/frilled-skin: a post-phase rule with one loop bounded by a constant', () => {
  assert.equal(rule.phase, 'post');
  const loops = rule.wgsl.match(/for \(var \$o = 0u; \$o < 6u; \$o\+\+\)/g) ?? [];
  assert.equal(loops.length, 1);
  assert.doesNotMatch(rule.wgsl, /\bwhile\b|\bloop\s*\{/);
});

test('rule/frilled-skin: compiles into the post code, and live changes keep the numbers', () => {
  const c = compileRules([{ rule: rule, id: 'frill', radius: 0.65, amp: 0.9, freq: 1.4, warp: 0.4, octaves: 4 }]);
  assert.ok(c.post && c.post.includes('snoise3('), 'the ridges are read every frame');
  assert.match(c.post, /rotate_axis\(/);
  const inst = c.instances[0];
  assert.equal(inst.values.radius, 0.65);
  assert.equal(inst.values.octaves, 4);
  inst.set({ amp: 1.1, speed: 0.3 });
  assert.equal(inst.values.amp, 1.1);
  assert.equal(inst.values.speed, 0.3);
  assert.throws(() => inst.set({ nope: 1 }), /has no param "nope"/);
});

// the ridged layer in JS: (1 - |n|)^2 is 1 only where the noise crosses zero, so the pushed-out radius stands in thin walls
test('rule/frilled-skin: a ridged value peaks only near the noise zero-crossings (thin crests)', () => {
  const ridge = (n) => (1 - Math.abs(n)) ** 2;
  assert.equal(ridge(0), 1);
  assert.ok(ridge(0.5) < 0.3 && ridge(-0.5) < 0.3);
  const xs = Array.from({ length: 201 }, (_, i) => -1 + i / 100);
  const high = xs.filter((n) => ridge(n) > 0.6).length / xs.length;
  assert.ok(high < 0.25, 'most of the range sits low: the crests are thin');
});
