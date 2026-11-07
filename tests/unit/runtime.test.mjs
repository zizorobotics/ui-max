// The runtime guard and the inputs module: pure parts (node --test tests/unit/runtime.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Guard, BudgetError, checkLoops, BUDGETS, CAPS } from '../../lib/engine/guard.js';
import { Inputs, inputUniforms, analyseAudio } from '../../lib/engine/inputs.js';
import { DriverSet } from '../../lib/engine/drivers.js';
import { withGpuLock } from '../../tools/gpu-lock.mjs';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const fakeEngine = () => ({ limits: { maxTextureDimension2D: 8192 } });

test('loops that can never end are refused; bounded ones and engine-style loops pass', () => {
  assert.equal(checkLoops('fn f() { for (var i = 0; i < 4; i++) { } }'), null);
  assert.equal(checkLoops('fn f() { var k = 0; loop { k++; if (k > 9) { break; } } }'), null);
  assert.equal(checkLoops('fn f() -> f32 { loop { return 1.0; } }'), null);
  assert.match(checkLoops('fn f() {\n  loop {\n    let x = 1;\n  }\n}'), /line 2: "loop \{" has no break or return/);
  assert.match(checkLoops('fn f() { while (true) { let y = 2; } }'), /while \(true\) \{" has no break/);
  // a break in a nested loop belongs to that loop, not to the outer one
  assert.ok(checkLoops('fn f() { loop { for (var i = 0; i < 3; i++) { break; } } }'));
  // comments don't count
  assert.ok(checkLoops('fn f() { loop { // break\n } }'));
  assert.equal(checkLoops('// loop { }\nfn f() {}'), null);
});

test('budgets refuse with numbers before anything is allocated; release gives the room back', () => {
  const g = new Guard(fakeEngine(), { tier: 'mobile' });
  assert.equal(g.admitParticles(200_000, 'a'), 200_000);
  assert.throws(() => g.admitParticles(200_000, 'b'), (e) => e instanceof BudgetError && /"b" asks for 200,000 particles; 200,000 exist and the tier allows 300,000/.test(e.message));
  g.releaseParticles(200_000); assert.equal(g.admitParticles(250_000, 'c'), 250_000);
  assert.throws(() => g.admitBytes(BUDGETS.mobile.gpuBytes + 1, 'huge'), /over budget \(mobile tier\): "huge" needs/);
  assert.throws(() => g.admitTexture(5000, 100, 'wide'), /5000×100; the tier allows 4096 px a side/);
  const heavy = new Guard(fakeEngine()).setTier('master', { heavy: 'a 30M-particle sand piece for a capture' });
  assert.equal(heavy.budget.particles, BUDGETS.master.particles * 2);
  assert.equal(new Guard(fakeEngine()).setTier('web', { heavy: 'x' }).budget.particles, BUDGETS.web.particles, 'heavy only lifts master');
});

test('watchdog: throttles after a run of slow frames, pauses past 200 ms, never acts in captures', () => {
  const g = new Guard(fakeEngine(), { tier: 'web' });
  const b = BUDGETS.web.frameMs;
  for (let i = 0; i < 4; i++) assert.equal(g.frame(b * 4), 'run');
  assert.ok(['skip', 'run'].includes(g.frame(b * 4)) && g.state === 'throttled', 'the fifth slow frame throttles');
  const seq = [g.frame(b * 4), g.frame(b * 4)]; assert.ok(seq.includes('skip') && seq.includes('run'), 'throttled: every other frame');
  g.frame(b * 0.5); assert.equal(g.state, 'running', 'a fast frame restores the rate');
  assert.equal(g.frame(250), 'pause'); assert.equal(g.state, 'paused'); assert.equal(g.frame(1), 'pause', 'stays paused until resumed');
  g.resume(); assert.equal(g.frame(1), 'run');
  const c = new Guard(fakeEngine(), { tier: 'web' });
  assert.equal(c.frame(900, { capture: true }), 'run'); assert.equal(c.report().slowFrames, 1); assert.equal(c.report().worstMs, 900);
});

test('caps: a ceiling over the tier that heavy cannot lift; a capture stops after three frames far over budget', () => {
  const g = new Guard(fakeEngine(), { tier: 'master' }).cap('bot');
  assert.equal(g.budget.particles, CAPS.bot.particles); assert.equal(g.budget.textureSize, 4096); assert.equal(g.where, 'master tier under bot caps');
  assert.throws(() => g.admitParticles(CAPS.bot.particles + 1, 'dust'), /over budget \(master tier under bot caps\).*caps allow 6,000,000/);
  g.setTier('master', { heavy: 'a justified heavy piece' }); assert.equal(g.budget.particles, CAPS.bot.particles, 'heavy does not lift the caps');
  assert.equal(new Guard(fakeEngine(), { tier: 'mobile' }).cap('bot').budget.particles, BUDGETS.mobile.particles, 'the lower number wins');
  assert.throws(() => g.cap('nope'), /no caps "nope"/);
  assert.equal(g.report().caps, 'bot');
  const c = new Guard(fakeEngine());
  assert.equal(c.frame(700, { capture: true }), 'run'); assert.equal(c.frame(700, { capture: true }), 'run');
  assert.equal(c.frame(700, { capture: true }), 'pause'); assert.equal(c.state, 'stopped');
  assert.match(c.messages.at(-1), /3 frames in a row took over 600 ms of GPU time in a capture/);
  const d = new Guard(fakeEngine());
  d.frame(700, { capture: true }); d.frame(700, { capture: true }); d.frame(20, { capture: true });
  assert.equal(d.frame(700, { capture: true }), 'run', 'a fast frame in between resets the count');
});

test('gpu-lock: a holder past holdMs is stopped and the lock released; a quick holder returns its value', async () => {
  const file = join(tmpdir(), `uimax-lock-test-${process.pid}.lock`);
  await assert.rejects(withGpuLock('slow capture', () => new Promise((r) => setTimeout(r, 2000)), { holdMs: 200, file }), /"slow capture" held the GPU for 0\.2 s and was stopped/);
  assert.ok(!existsSync(file), 'the lock file is gone');
  assert.equal(await withGpuLock('quick', async () => 7, { holdMs: 5000, file }), 7);
  assert.ok(!existsSync(file));
});

test('device loss: the third reset within a minute stops the piece', () => {
  const g = new Guard(fakeEngine());
  assert.equal(g.lost(1000), true); assert.equal(g.lost(2000), true); assert.equal(g.lost(3000), false); assert.equal(g.state, 'stopped');
  const h = new Guard(fakeEngine());
  assert.equal(h.lost(0), true); assert.equal(h.lost(61_000), true); assert.equal(h.lost(122_000), true, 'losses a minute apart are forgiven');
});

test('scripted inputs: drivers as data, exact velocities, the same after a seek; uniforms in frame order', () => {
  const D = new DriverSet({ seed: 1 });
  const script = { pointer: { x: { driver: 'keys', keys: [[0, 0], [1, 1]], interp: 'linear' }, y: 0.25, down: 1 }, scroll: { progress: { driver: 'keys', keys: [[0, 0], [1, 2]], interp: 'linear', over: 'time' } } };
  D.prepare(script);
  const inp = new Inputs({ fps: 30, source: 'script', script, drivers: D });
  const clock = (f) => ({ frame: f, time: f / 30, dt: 1 / 30, phase: (f % 60) / 60, fps: 30, loop: 60, params: {} });
  const s15 = inp.sample(15, clock(15));
  assert.ok(near(s15.pointer.x, 0.25) && s15.pointer.y === 0.25 && s15.pointer.down === 1);
  assert.ok(near(s15.pointer.vx, 0.5, 1e-9), `x moves 1 per loop of 2 s → 0.5 per second, got ${s15.pointer.vx}`);
  assert.ok(near(s15.scroll.progress, 1, 1e-9) && near(s15.scroll.velocity, 2, 1e-9), 'scroll keyed over time');
  const fresh = new Inputs({ fps: 30, source: 'script', script, drivers: D });
  assert.deepEqual(fresh.sample(15, clock(15)), s15, 'a seek straight to frame 15 = playing up to it');
  const u = inputUniforms(s15);
  assert.deepEqual([...u].map((v) => +v.toFixed(4)), [0.25, 0.25, 1, 0, 0.5, 0, 0.5, 0, 1, 0, 2, 1, 0, 0, 0, 0]);
  // drivers read inputs by name
  const viaInput = D.value({ driver: 'expr', expr: '1 + input.pointer.x * 2' }, { ...clock(15), inputs: s15 }, {});
  assert.ok(near(viaInput, 1.5));
  const overScroll = D.value({ driver: 'keys', keys: [[0, 10], [2, 30]], over: 'input.scroll.progress', interp: 'linear' }, { ...clock(15), inputs: s15 }, {});
  assert.ok(near(overScroll, 20), `keys over the scroll position: ${overScroll}`);
});

test('replay: a recording plays back frame by frame and holds its last frame', () => {
  const rec = { fps: 30, frames: [0, 1, 2].map((k) => ({ pointer: { x: k / 10, y: 0, down: 0, inside: 1, vx: 3, vy: 0, speed: 3, clicks: k }, scroll: { progress: 0, page: 0, velocity: 0, visible: 1 }, viewport: {}, visible: 1, audio: { level: 0, bass: 0, mid: 0, treble: 0, beat: 0 } })) };
  const inp = new Inputs({ fps: 30, source: 'replay', recording: rec });
  assert.equal(inp.sample(1, {}).pointer.x, 0.1); assert.equal(inp.sample(7, {}).pointer.clicks, 2, 'past the end: the last frame');
  assert.equal(inp.sample(2, {}).pointer.vx, 3, 'recorded velocities are kept');
  assert.throws(() => new Inputs({ source: 'replay' }), /replay needs a recording/);
});

test('record: record() keeps every sampled frame, recording() hands them back (the preview saves it), and they replay', () => {
  const D = new DriverSet({ seed: 1 });
  const script = { pointer: { x: { driver: 'keys', keys: [[0, 0], [1, 1]], interp: 'linear' }, y: 0.5 } };
  D.prepare(script);
  const clock = (f) => ({ frame: f, time: f / 30, dt: 1 / 30, phase: (f % 30) / 30, fps: 30, loop: 30, params: {} });
  for (const opts of [{}, { recording: null }]) {                 // with or without a replay option: recording() is the method
    const inp = new Inputs({ fps: 30, source: 'script', script, drivers: D, ...opts });
    assert.equal(typeof inp.recording, 'function', 'recording() is not hidden by an option');
    assert.equal(inp.recording(), null, 'nothing recorded yet');
    inp.sample(0, clock(0));
    inp.record(true);
    for (let f = 1; f <= 6; f++) inp.sample(f, clock(f));
    inp.record(false);
    inp.sample(7, clock(7));                                         // stopped: not kept
    const rec = inp.recording();
    assert.equal(rec.fps, 30);
    assert.equal(rec.frames.length, 6);
    assert.ok(near(rec.frames[2].pointer.x, 0.1) && rec.frames[2].pointer.y === 0.5, `frame 3 recorded: ${JSON.stringify(rec.frames[2].pointer)}`);
    const again = new Inputs({ fps: 30, source: 'replay', recording: JSON.parse(JSON.stringify(rec)) });
    assert.deepEqual(again.sample(2, {}), rec.frames[2], 'the saved recording replays');
  }
});

test('audio analysis: a bass tone lights the bass band, a hiss the treble, silence nothing', () => {
  const sr = 44100, N = 2048;
  const tone = (hz, amp) => Float32Array.from({ length: N }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / sr));
  const bass = analyseAudio(tone(80, 0.8), sr), treble = analyseAudio(tone(5000, 0.8), sr), quiet = analyseAudio(new Float32Array(N), sr);
  assert.ok(bass.bass > 0.5 && bass.treble < 0.1, `80 Hz: bass ${bass.bass}, treble ${bass.treble}`);
  assert.ok(treble.treble > 0.5 && treble.bass < 0.1, `5 kHz: treble ${treble.treble}, bass ${treble.bass}`);
  assert.ok(quiet.level === 0 && quiet.bass === 0 && quiet.mid === 0 && quiet.treble === 0, 'silence');
  assert.ok(analyseAudio(tone(80, 0.2), sr).level < bass.level, 'louder is higher');
});
