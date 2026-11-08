// rule/perforate: the plugin's own test (node --test plugins/rule/perforate/test.mjs; plugins check runs it)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin from './index.js';
import { validatePlugin } from '../../../lib/engine/plugins.js';
import { compileRules } from '../../../lib/engine/rules.js';

const rule = plugin.rules.perforate;

test('rule/perforate: the definitions pass the plugin check', () => {
  assert.deepEqual(validatePlugin(plugin, 'rule/perforate'), []);
});

test('rule/perforate: a post-phase constraint with one bounded 9-cell loop', () => {
  assert.equal(rule.phase, 'post');
  const loops = rule.wgsl.match(/\bfor\s*\(/g) ?? [];
  assert.equal(loops.length, 1, 'exactly one loop');
  assert.match(rule.wgsl, /\$k < 9;/, 'the loop is bounded to the 3 × 3 cells');
  assert.doesNotMatch(rule.wgsl, /\bwhile\b|\bloop\s*\{/, 'no open-ended loops');
});

test('rule/perforate: the composer compiles it into the post code, and live changes keep the numbers', () => {
  const c = compileRules([{ rule: rule, id: 'holes', radius: 0.3, cell: 0.25, axis: [0, 0.2, 1], depth: [-0.5, 0.5] }]);
  assert.ok(c.post && c.post.includes('basis('), 'the hole field is in the post phase');
  assert.match(c.post, /hash22\(/, 'each cell jitters its hole from a hash');
  const inst = c.instances[0];
  assert.equal(inst.values.radius, 0.3);
  assert.equal(inst.values.cell, 0.25);
  assert.deepEqual([...inst.values.depth], [-0.5, 0.5]);
  inst.set({ radius: 0.45, strength: 0.5 });
  assert.equal(inst.values.radius, 0.45);
  assert.equal(inst.values.strength, 0.5);
  assert.throws(() => inst.set({ nope: 1 }), /has no param "nope"/);
});

test('rule/perforate: closed by default (radius 0), so adding it changes nothing until a driver opens it', () => {
  assert.equal(rule.params.radius, 0);
  assert.match(rule.wgsl, /R\.radius > 0\.0/);
});
