// The comparer's measures (tools/metrics.py, analyze.py, compare.py) are python: this runs their plain-assert
// suite, tests/python/test_metrics.py, so `npm test` covers them. node --test tests/unit/metrics.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SUITE = join(ROOT, 'tests', 'python', 'test_metrics.py');

// a python that has numpy, scipy and PIL (PYTHON=... picks one explicitly); the Windows Store stub fails this probe
function findPython() {
  for (const cmd of [process.env.PYTHON, 'python', 'python3', 'py'].filter(Boolean)) {
    const r = spawnSync(cmd, ['-c', 'import numpy, scipy, PIL; print("ok")'], { encoding: 'utf8', timeout: 60000 });
    if (r.status === 0 && r.stdout.trim() === 'ok') return cmd;
  }
  return null;
}

const python = findPython();

test('metrics: tests/python/test_metrics.py passes (edges, orientation, palette, strokes, grain, motion, compare deltas)',
  { skip: python ? false : 'no python with numpy, scipy and PIL found: install them or set PYTHON=<path>', timeout: 600000 },
  () => {
    const r = spawnSync(python, [SUITE], { cwd: ROOT, encoding: 'utf8', timeout: 600000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    assert.equal(r.status, 0, `python suite failed (exit ${r.status}):\n${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /all passed/);
  });
