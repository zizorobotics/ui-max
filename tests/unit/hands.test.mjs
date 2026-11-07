// Handwriting capture (tools/hand.py) is python: this runs its plain-assert suite, tests/python/test_hands.py, so
// `npm test` covers it, and checks a captured hand writes back through tools/hand.mjs. node --test tests/unit/hands.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeText } from '../../lib/engine/lettering.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SUITE = join(ROOT, 'tests', 'python', 'test_hands.py');

// a python that has numpy, scipy and PIL (PYTHON=... picks one explicitly); the Windows Store stub fails this probe
function findPython() {
  for (const cmd of [process.env.PYTHON, 'python', 'python3', 'py'].filter(Boolean)) {
    const r = spawnSync(cmd, ['-c', 'import numpy, scipy, PIL; print("ok")'], { encoding: 'utf8', timeout: 60000 });
    if (r.status === 0 && r.stdout.trim() === 'ok') return cmd;
  }
  return null;
}
const python = findPython();

test('hands: tests/python/test_hands.py passes (thinning, strokes through crossings, slant, finding lines, a capture round trip)',
  { skip: python ? false : 'no python with numpy, scipy and PIL found: install them or set PYTHON=<path>', timeout: 600000 },
  () => {
    const r = spawnSync(python, [SUITE], { cwd: ROOT, encoding: 'utf8', timeout: 600000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    assert.equal(r.status, 0, `python suite failed (exit ${r.status}):\n${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /all passed/);
  });

test('hands: every hand in hands/ writes its own captured lines back into their word boxes', () => {
  for (const name of ['taste-rings-lower', 'taste-rings-caps', 'chromance-letter']) {
    const text = readFileSync(join(ROOT, 'hands', `${name}.json`), 'utf8'), hand = JSON.parse(text);
    assert.equal(hand.hand, 1);
    let words = 0;
    for (const line of hand.from.lines) for (const w of line.words) {
      const out = writeText({ text: w.text, hand: text, box: w.box, boxFit: 'width', at: [w.box[0], w.baseline], size: line.cap, slant: line.slant }, { pen: hand.pen.px });
      assert.ok(Math.abs(out.ink[0] - w.box[0]) < 1e-6 && Math.abs(out.ink[2] - w.box[2]) < 1e-6, `${name} "${w.text}": side to side on its box`);
      words++;
    }
    assert.ok(words >= 9, `${name}: ${words} words`);
  }
});
