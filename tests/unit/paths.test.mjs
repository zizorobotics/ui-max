import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePath, getPath, setPath, derive, listPaths, resolveParams, liveValues } from '../../lib/engine/paths.js';

const doc = { name: 'a', params: { spin: { value: 1, min: 0, max: 4 } }, systems: { ink: { type: 'particles', rules: [{ rule: 'curl', strength: '$spin' }, { rule: 'drag', k: 0.4 }] } } };

test('paths parse dots and brackets', () => {
  assert.deepEqual(parsePath('systems.ink.rules[1].k'), ['systems', 'ink', 'rules', 1, 'k']);
  assert.equal(getPath(doc, 'systems.ink.rules[1].k'), 0.4);
  assert.equal(getPath(doc, 'systems.nope.x'), undefined);
});

test('setPath creates intermediate objects and arrays', () => {
  const d = {};
  setPath(d, 'a.b[2].c', 5);
  assert.ok(Array.isArray(d.a.b) && d.a.b.length === 3 && d.a.b[2].c === 5);
});

test('derive copies, applies edits, deletes with undefined and records lineage', () => {
  const d2 = derive(doc, { 'systems.ink.rules[1].k': 0.9, 'systems.ink.rules[0]': undefined, 'post': [['bloom', { strength: 0.3 }]] }, { name: 'b' });
  assert.equal(getPath(doc, 'systems.ink.rules[1].k'), 0.4, 'the source is untouched');
  assert.equal(d2.systems.ink.rules.length, 1);
  assert.equal(d2.systems.ink.rules[0].k, 0.9);
  assert.equal(d2.name, 'b');
  assert.deepEqual(d2.derivedFrom, { name: 'a', edits: ['systems.ink.rules[1].k', 'systems.ink.rules[0]', 'post'] });
});

test('listPaths enumerates every leaf', () => {
  const paths = listPaths(doc).map(([p]) => p);
  assert.ok(paths.includes('systems.ink.rules[0].strength'));
  assert.ok(paths.includes('params.spin.value'));
});

test('$param references resolve against the live params', () => {
  const params = { spin: 2.5 };
  assert.deepEqual(resolveParams({ a: '$spin', b: ['$spin', 1], c: 'x' }, params), { a: 2.5, b: [2.5, 1], c: 'x' });
  assert.deepEqual(liveValues({ rule: 'curl', strength: '$spin', scale: 1 }, params), { strength: 2.5 });
  assert.equal(liveValues({ rule: 'drag', k: 0.4 }, params), null);
});
