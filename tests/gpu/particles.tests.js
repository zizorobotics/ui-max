// Particles v2: emitters as data, rules, the neighbour grid, species, death events, sorted drawing, the scan.
import { ParticleSystem, Texture, TextureUsage, Buffer, BufferUsage } from '../../lib/engine/index.js';
import { Scan } from '../../lib/engine/scan.js';
import { engine, assert, near, mean } from './harness.js';

// run n frames of a system; returns the engine's graph helper for drawing when `draw` is given
async function run(e, ps, frames, { dt = 0.1, emit = 0, draw = null } = {}) {
  for (let f = 0; f < frames; f++) {
    const g = e.beginFrame({ frame: f, time: f * dt, dt });
    if (emit && f === 0) ps.emit(emit);
    ps.step(g, { dt, frame: f });
    if (draw) draw(g);
    e.endFrame(g);
  }
  await e.device.queue.onSubmittedWorkDone();
}
const field = (alive, i, k) => alive.data[i * alive.stride + k];   // 0..2 pos, 3 life, 4..6 vel, 7 age, 8..11 color, 12..15 misc, 16..19 aux

export const tests = {
  async 'scan: exclusive prefix sums match the CPU at 5k, 300k and 1.2M'() {
    const e = await engine(8, 8);
    for (const n of [5000, 300_000, 1_200_000]) {
      // scan buffers carry the 64-word guard header the engine puts in front of every list (see particles.js)
      const src = new Uint32Array(64 + n); let seed = 7; for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) >>> 0; src[64 + i] = seed % 5; }
      const a = new Buffer(e, { label: 'src', data: src, usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC | BufferUsage.COPY_DST });
      const b = new Buffer(e, { label: 'dst', size: 256 + n * 4, usage: BufferUsage.STORAGE | BufferUsage.COPY_SRC | BufferUsage.COPY_DST });
      const scan = new Scan(e, { n, label: 'test scan' });
      const g = e.beginFrame({ frame: 0, time: 0 });
      scan.run(g, { src: a, dst: b });
      e.endFrame(g);
      const out = new Uint32Array(await b.read(256)), srcData = src.subarray(64);
      let acc = 0;
      for (let i = 0; i < n; i++) { if (out[i] !== acc) throw new Error(`n=${n}: dst[${i}] = ${out[i]}, expected ${acc} (levels ${scan.levels.length})`); acc += srcData[i]; }
      a.destroy(); b.destroy(); scan.destroy();
    }
    await e.shaders.check();
  },

  async 'particles v2: an emitter as data plus rules moves particles deterministically'() {
    const e = await engine(8, 8);
    const ps = new ParticleSystem(e, { label: 'v2', capacity: 4096,
      emitters: [{ shape: 'point', center: [0, 0.5, 0], velocity: 'direction', dir: [1, 0, 0], speed: 1, life: 10 }],
      rules: [{ rule: 'gravity', g: [0, 0, 0] }, { rule: 'colorOverLife', from: [1, 0, 0, 1], to: [0, 0, 1, 1] }] });
    await run(e, ps, 10, { emit: 300 });
    const c = await ps.counts();
    assert(c.alive === 300, 'alive ' + c.alive);
    const alive = await ps.readAlive();
    for (let i = 0; i < alive.count; i++) {
      assert(near(field(alive, i, 0), 1.0, 1e-4) && near(field(alive, i, 1), 0.5, 1e-5), `particle ${i} at ${field(alive, i, 0)}, ${field(alive, i, 1)}`);
      assert(near(field(alive, i, 7), 1.0, 1e-5), 'age ' + field(alive, i, 7));
      assert(field(alive, i, 8) < 1 && field(alive, i, 10) > 0, 'colour did not move over life');
    }
    await e.shaders.check();
  },

  async 'particles v2: changing a rule value never rebuilds a pipeline'() {
    const e = await engine(8, 8);
    const ps = new ParticleSystem(e, { label: 'v2', capacity: 1024, emitters: [{ shape: 'point', life: 10 }], rules: [{ rule: 'gravity', g: [0, 0, 0] }] });
    await run(e, ps, 2, { emit: 100 });
    const pipelines = e.shaders.compute.size, modules = e.shaders.modules.size;
    ps.rule('gravity', { g: [0, -1, 0] });
    await run(e, ps, 5);
    assert(e.shaders.compute.size === pipelines && e.shaders.modules.size === modules, 'a rule edit rebuilt shaders');
    const alive = await ps.readAlive();
    assert(field(alive, 0, 5) < -0.4, 'gravity did not apply: vel.y = ' + field(alive, 0, 5));
    assert(ps.rule('gravity').g[1] === -1, 'rule() does not read back');
    await e.shaders.check();
  },

  async 'particles v2: grid tables (counts, starts, sorted) agree with the CPU'() {
    const e = await engine(8, 8);
    const ps = new ParticleSystem(e, { label: 'gt', capacity: 256, maxNeighbors: 64,
      emitters: [{ id: 'A', shape: 'point', center: [0.5, 0.5, 0.5], life: 10 }, { id: 'B', shape: 'point', center: [-0.5, -0.5, -0.5], life: 10 }],
      rules: [{ rule: 'density', radius: 0.2 }], grid: { min: [-1, -1, -1], max: [1, 1, 1], cell: 0.25 } });
    const g = e.beginFrame({ frame: 0, time: 0, dt: 0.1 }); ps.emit(3, 'A'); ps.emit(2, 'B'); ps.step(g, { dt: 0.1, frame: 0 }); e.endFrame(g);
    await e.device.queue.onSubmittedWorkDone();
    const c = await ps.counts();
    const ind = new Uint32Array(await ps.indirect.read(256));
    const counts = new Uint32Array(await ps.gridBins.counts.read());
    const table = new Uint32Array(await ps.gridBins.table.read());
    const lists = new Uint32Array(await ps.lists.read(256));
    const n = ps.capacity, gp = ps.gridBins.gp, cells = ps.grid.cells;
    const nonzero = []; for (let i = 0; i < cells; i++) if (counts[i]) nonzero.push([i, counts[i]]);
    const total = counts.slice(0, cells).reduce((a, b) => a + b, 0);
    // the emitted state (state[0]) of the first slots, as a bot would dump it
    const st = new Float32Array(await ps.state[0].read(256, 6 * 16 * 6)), su = new Uint32Array(st.buffer), st1 = new Float32Array(await ps.state[1].read(256, 6 * 16 * 6));
    const v3 = (a, o) => Array.from(a.subarray(o, o + 3)).map((v) => v.toFixed(3)).join(' ');
    const slots = []; for (let s = 0; s < 6; s++) slots.push(`slot${s}: A pos ${v3(st, s * 24)} vel ${v3(st, s * 24 + 4)} | B pos ${v3(st1, s * 24)} vel ${v3(st1, s * 24 + 4)} life ${st[s * 24 + 3]} meta ${Array.from(su.subarray(s * 24 + 20, s * 24 + 24)).join(' ')}`);
    const wgsl = ps.computeWGSL('sys');
    const excerpt = (wgsl.match(/fn emitter_0[\s\S]*?\n}/) ?? [''])[0] + '\n' + (wgsl.match(/fn emit_dispatch[\s\S]*?\n}/) ?? [''])[0] + '\n' + (wgsl.match(/fn emit_main[\s\S]*?\n}/) ?? [''])[0];
    const info = `counts ${JSON.stringify(c)} dispatch ${ind[0]} grid n=${ps.grid.n} cells=${cells} gp=${gp} nonzero=${JSON.stringify(nonzero)} starts[cells]=${table[cells]} sortedN=${Array.from(lists.subarray(3 * n, 3 * n + 8)).join(',')} alive0=${Array.from(lists.subarray(n, n + 6)).join(',')}\n${slots.join('\n')}\n${excerpt}`;
    assert(c.alive === 5 && ind[0] === 1, 'basic bookkeeping: ' + info);
    assert(total === 5 && nonzero.length === 2 && nonzero[0][1] === 2 && nonzero[1][1] === 3, 'cell counts: ' + info);
    // exclusive scan: starts[i] = Σ counts[0..i)
    let acc = 0; for (let i = 0; i <= cells; i++) { if (table[i] !== acc) throw new Error(`starts[${i}] = ${table[i]}, expected ${acc}: ` + info); acc += counts[i] ?? 0; }
    const alive = await ps.readAlive();
    for (let i = 0; i < alive.count; i++) { const d = field(alive, i, 18); assert(d === 1 || d === 2, `particle ${i} counted ${d}: ` + info); }
    await e.shaders.check();
  },

  // Regression: on this machine stray single words (another kernel's counter, a buffer size, a bit) land at the
  // start of freshly used buffers during a frame, through no kernel of ours. Every particle buffer carries a
  // 256-byte guard header for that reason. This test runs 300 one-frame systems and fails if any particle data
  // (not the header) changes between the end of emission and the end of the frame.
  async 'particles v2: guard headers absorb the stray writes; particle data stays intact over 300 runs'() {
    const e = await engine(8, 8);
    let headerTouched = 0;
    const two = [{ id: 'A', shape: 'point', center: [0.5, 0.5, 0.5], life: 10 }, { id: 'B', shape: 'point', center: [-0.5, -0.5, -0.5], life: 10 }];
    const grid = { min: [-1, -1, -1], max: [1, 1, 1], cell: 0.25 };
    const base = { emitters: two, rules: [{ rule: 'gravity', g: [0, 0, 0] }], grid };
    const variants = {
      'E grid, all stages, profiler on': { ...base },
      'G grid, all stages, profiler off': { ...base, noprof: true },
      'H no grid, profiler off': { emitters: two, rules: [{ rule: 'gravity', g: [0, 0, 0] }], noprof: true },
    };
    const report = []; const kept = [];
    for (const [name, { debugSkip, keep, noprof, ...opts }] of Object.entries(variants)) {
      let bad = 0; const examples = [];
      e.profiler.enabled = !noprof;
      for (let run = 0; run < 100; run++) {
        const ps = new ParticleSystem(e, { label: 'probe', capacity: 256, ...opts });
        ps.debugSkip = debugSkip;
        ps.debugSnapshot = new Buffer(e, { label: 'snap', size: 256 + 5 * 96, usage: BufferUsage.COPY_DST | BufferUsage.COPY_SRC });
        ps.debugSnapshotEnd = new Buffer(e, { label: 'snap-end', size: 256 + 5 * 96, usage: BufferUsage.COPY_DST | BufferUsage.COPY_SRC });
        const g = e.beginFrame({ frame: 0, time: 0, dt: 0.1 });
        if (opts.emitters.length === 2) { ps.emit(3, 'A'); ps.emit(2, 'B'); } else ps.emit(5);
        ps.step(g, { dt: 0.1, frame: 0 }); e.endFrame(g);
        await e.device.queue.onSubmittedWorkDone();
        const whole = new Float32Array(await ps.state[0].read(0, 256 + 5 * 96)), a = whole.subarray(64), snap = new Float32Array(await ps.debugSnapshot.read()).subarray(64);
        const head = new Uint32Array(whole.buffer, 0, 4);
        if (head[0] || head[1] || head[2] || head[3]) headerTouched++;   // the guard header absorbing a stray word: expected on this machine
        for (let s = 0; s < 5; s++) {
          const x = a[s * 24], y = a[s * 24 + 1], z = a[s * 24 + 2];
          const ok = (near(x, 0.5, 1e-6) && near(y, 0.5, 1e-6) && near(z, 0.5, 1e-6)) || (near(x, -0.5, 1e-6) && near(y, -0.5, 1e-6) && near(z, -0.5, 1e-6));
          if (!ok) {
            bad++;
            // is the memory wrong, or the readback? read it twice more and once through a GPU copy
            await new Promise((r) => setTimeout(r, 50));
            const b = new Float32Array(await ps.state[0].read(256, 5 * 96)), end = new Float32Array(await ps.debugSnapshotEnd.read()).subarray(64);
            const bits = (f) => Array.from(new Uint32Array(f.buffer, f.byteOffset, 2)).map((v) => v.toString(16)).join('/');
            if (examples.length < 4) examples.push(`run ${run} slot ${s}: bits ${bits(a.subarray(s * 24))} | 50ms later ${bits(b.subarray(s * 24))} | end-of-frame copy ${bits(end.subarray(s * 24))} | after-emit copy ${bits(snap.subarray(s * 24))}`);
          }
        }
        if (keep) kept.push(ps); else { ps.debugSnapshot.destroy(); ps.debugSnapshotEnd.destroy(); ps.destroy(); }
      }
      report.push(`${name}: ${bad} bad slots of 500; ${examples.join('; ')}`);
    }
    e.profiler.enabled = true;
    console.log(report.join('\n') + `\nguard headers touched in ${headerTouched} of 300 runs`);
    assert(!report.some((r) => !r.includes(': 0 bad')), report.join('\n'));
  },

  async 'particles v2: grid stress keeps every particle across frames'() {
    const e = await engine(8, 8);
    const ps = new ParticleSystem(e, { label: 'stress', capacity: 32768, maxNeighbors: 16,
      emitters: [{ shape: 'box', extent: [2, 2, 2], velocity: 'random', speed: [0.2, 0.4], life: 100 }],
      rules: [{ rule: 'density', radius: 0.1 }, { rule: 'bounds', min: [-1, -1, -1], max: [1, 1, 1], mode: 1 }] });
    for (let f = 0; f < 10; f++) {
      const g = e.beginFrame({ frame: f, time: f * 0.1, dt: 0.1 });
      if (f === 0) ps.emit(20000);
      ps.step(g, { dt: 0.1, frame: f });
      e.endFrame(g);
      const c = await ps.counts();
      const ind = new Uint32Array(await ps.indirect.read(256));
      assert(c.alive === 20000 && c.nanKilled === 0, `frame ${f}: ${JSON.stringify(c)} indirect ${Array.from(ind).join(',')}`);
    }
    await e.shaders.check();
  },

  async 'particles v2: the neighbour grid finds every neighbour (density)'() {
    const e = await engine(8, 8);
    const N = 60;
    const ps = new ParticleSystem(e, { label: 'nb', capacity: 1024, maxNeighbors: 256,
      emitters: [{ shape: 'sphere', radius: 0.04, center: [0.31, -0.22, 0.17], life: 10 }],
      rules: [{ rule: 'density', radius: 0.3 }], grid: { min: [-1, -1, -1], max: [1, 1, 1], cell: 0.3 } });
    await run(e, ps, 1, { emit: N });
    const alive = await ps.readAlive();
    const c = await ps.counts();
    assert(alive.count === N, 'alive ' + alive.count + ' counts ' + JSON.stringify(c));
    const seen = []; for (let i = 0; i < N; i++) seen.push(field(alive, i, 18));
    for (let i = 0; i < N; i++) assert(field(alive, i, 18) === N - 1, `particle ${i} counted ${field(alive, i, 18)} neighbours, expected ${N - 1}; all: ${seen.join(',')}`);
    // a second cluster far away must not be counted
    const ps2 = new ParticleSystem(e, { label: 'nb2', capacity: 1024, maxNeighbors: 256,
      emitters: [{ shape: 'point', center: [0.5, 0.5, 0.5], life: 10 }, { shape: 'point', center: [-0.5, -0.5, -0.5], life: 10 }],
      rules: [{ rule: 'density', radius: 0.2 }], grid: { min: [-1, -1, -1], max: [1, 1, 1], cell: 0.25 } });
    const g = e.beginFrame({ frame: 0, time: 0, dt: 0.1 }); ps2.emit(10, 0); ps2.emit(5, 1); ps2.step(g, { dt: 0.1, frame: 0 }); e.endFrame(g);
    const a2 = await ps2.readAlive();
    for (let i = 0; i < a2.count; i++) { const n = field(a2, i, 18); assert(n === 9 || n === 4, `cluster particle counted ${n}`); }
    await e.shaders.check();
  },

  async 'particles v2: boids rules run on 20k particles with a wrapping grid'() {
    const e = await engine(8, 8);
    const ps = new ParticleSystem(e, { label: 'boids', capacity: 32768, maxNeighbors: 32,
      emitters: [{ shape: 'box', extent: [2, 2, 2], velocity: 'random', speed: [0.2, 0.4], life: 100 }],
      rules: [{ rule: 'separate', radius: 0.05, strength: 2 }, { rule: 'align', radius: 0.1, strength: 1 }, { rule: 'cohere', radius: 0.1, strength: 1 }, { rule: 'limitSpeed', max: 0.5 }, { rule: 'bounds', min: [-1, -1, -1], max: [1, 1, 1], mode: 1 }] });
    const t0 = performance.now();
    const trace = [];
    for (let f = 0; f < 10; f++) {
      const g = e.beginFrame({ frame: f, time: f * 0.1, dt: 0.1 });
      if (f === 0) ps.emit(20000);
      ps.step(g, { dt: 0.1, frame: f });
      e.endFrame(g);
      const cf = await ps.counts();
      const hdr = new Uint32Array(await ps.counters.read(0, 16)), lh = new Uint32Array(await ps.lists.read(0, 16));
      trace.push(`f${f}: ${JSON.stringify(cf)} counters-header ${Array.from(hdr).join(',')} lists-header ${Array.from(lh).join(',')}`);
      if (cf.alive !== 20000 || cf.nanKilled !== 0) break;
    }
    const c = await ps.counts();
    assert(c.alive === 20000 && c.nanKilled === 0, trace.join('\n'));
    const alive = await ps.readAlive(20000);
    // bounds is a post rule: it runs after the position is integrated, so every particle ends the frame inside, exactly
    for (let i = 0; i < alive.count; i++) for (let k = 0; k < 3; k++) {
      const x = field(alive, i, k), v = field(alive, i, 4 + k);
      assert(x >= -1 && x <= 1, `escaped the wrap bounds: particle ${i} axis ${k} at ${x} (velocity ${v}, one step = ${(v * 0.1).toFixed(4)})`);
    }
    console.log('boids 20k × 10 frames:', (performance.now() - t0).toFixed(0), 'ms wall');
    await e.shaders.check();
  },

  // Regression: nested loops around a tiny neighbour body made this machine's driver fail pipeline creation
  // (E_OUTOFMEMORY); the flat neighbour loop in particles.js is the fix. Every body shape must still build.
  async 'particles v2: neighbour rules of every shape build a pipeline (driver regression)'() {
    const e = await engine(8, 8);
    const two = [{ shape: 'point', center: [0, 0, 0], kind: 'a', life: 10 }, { shape: 'point', center: [0.1, 0, 0], kind: 'b', life: 10 }];
    const one = [{ shape: 'point', center: [0, 0, 0], life: 10 }];
    const variants = {
      'n (engine select form)': { each: `$acc -= n * w;`, emitters: one, kinds: [], cell: 0.5 },
      'd / max(dist, eps)': { each: `let nn = d / max(dist, 1e-6); $acc -= nn * w;`, emitters: one, kinds: [], cell: 0.5 },
      'normalize(d + eps)': { each: `let nn = normalize(d + vec3f(1e-9, 0.0, 0.0)); $acc -= nn * w;`, emitters: one, kinds: [], cell: 0.5 },
      'if-guarded var': { each: `var nn = vec3f(0.0); if (dist > 1e-6) { nn = d / dist; } $acc -= nn * w;`, emitters: one, kinds: [], cell: 0.5 },
      'inverse sqrt': { each: `let nn = d * inverseSqrt(max(dot(d, d), 1e-12)); $acc -= nn * w;`, emitters: one, kinds: [], cell: 0.5 },
    };
    const report = [];
    for (const [name, v] of Object.entries(variants)) {
      const ps = new ParticleSystem(e, { label: 'nbprobe', capacity: 256, kinds: v.kinds, emitters: v.emitters,
        rules: [{ rule: { phase: 'neighbor', params: { radius: 0.5, strength: 1, ...(v.params ?? {}) }, pre: `var $acc = vec3f(0.0);`, each: v.each, post: `p.vel += $acc * R.strength * dt;` } }],
        grid: { min: [-1, -1, -1], max: [1, 1, 1], cell: v.cell } });
      // create the simulate pipeline asynchronously, three attempts, to see whether a failure is transient
      const src = ps.computeWGSL('sim', 0);
      const layout = e.device.createPipelineLayout({ bindGroupLayouts: [e.frameLayout, ps.simLayouts[0], ps.resLayout] });
      const attempts = [];
      for (let a = 0; a < 3; a++) {
        const module = e.device.createShaderModule({ code: e.shaders.preprocess(src + `\n// attempt ${a}`) });
        try { await e.device.createComputePipelineAsync({ layout, compute: { module, entryPoint: 'sim_main' } }); attempts.push('ok'); }
        catch (err) { attempts.push('FAIL ' + String(err.message ?? err).slice(0, 60)); }
      }
      report.push(`${name}: ${attempts.join(' | ')}`);
      ps.destroy();
    }
    console.log(report.join('\n'));
    assert(!report.some((r) => r.includes('FAIL')), report.join('\n'));
  },

  async 'particles v2: species interact through the matrix'() {
    const e = await engine(8, 8);
    // kind a at the origin attracts kind b placed to its right; a itself is not attracted by b
    const ps = new ParticleSystem(e, { label: 'species', capacity: 1024, kinds: ['a', 'b'], maxNeighbors: 64,
      emitters: [{ id: 'A', shape: 'point', center: [0, 0, 0], kind: 'a', life: 10 }, { id: 'B', shape: 'point', center: [0.1, 0, 0], kind: 'b', life: 10 }],
      rules: [{ rule: 'interact', radius: 0.5, strength: 4, K: 2, m: [[0, 0], [1, 0]] }], grid: { min: [-1, -1, -1], max: [1, 1, 1], cell: 0.5 } });
    ps.debugSnapshot = new Buffer(e, { label: 'snap', size: 256 + 2 * 96, usage: BufferUsage.COPY_DST | BufferUsage.COPY_SRC });
    const g = e.beginFrame({ frame: 0, time: 0, dt: 0.1 }); ps.emit(1, 'A'); ps.emit(1, 'B'); ps.step(g, { dt: 0.1, frame: 0 }); e.endFrame(g);
    await e.shaders.check();   // a compile error here would silently skip every dispatch
    const alive = await ps.readAlive();
    const snap = new Float32Array(await ps.debugSnapshot.read()).subarray(64), su = new Uint32Array(snap.buffer, snap.byteOffset);
    const emitted = [0, 1].map((s) => `slot${s} pos ${Array.from(snap.subarray(s * 24, s * 24 + 3)).map((v) => v.toFixed(2))} life ${snap[s * 24 + 3]} age ${snap[s * 24 + 7]} kind ${su[s * 24 + 20]} flags ${su[s * 24 + 22].toString(16)}`).join('; ');
    assert(alive.count === 2, 'alive ' + alive.count + ' ' + JSON.stringify(await ps.counts()) + ' emitted: ' + emitted);
    let a = null, b = null;
    for (let i = 0; i < 2; i++) { const kind = new Uint32Array(alive.data.buffer, alive.data.byteOffset + (i * alive.stride + 20) * 4, 1)[0]; if (kind === 0) a = i; else b = i; }
    assert(a != null && b != null, 'kinds not recorded');
    assert(field(alive, b, 4) < -0.01, 'b was not pulled towards a: vel.x ' + field(alive, b, 4));
    assert(near(field(alive, a, 4), 0, 1e-6), 'a moved although its matrix row is zero');
    await e.shaders.check();
  },

  async 'particles v2: death events spawn children'() {
    const e = await engine(8, 8);
    const ps = new ParticleSystem(e, { label: 'death', capacity: 4096, kinds: ['spark', 'ash'],
      emitters: [{ shape: 'point', kind: 'spark', life: 0.05, velocity: 'direction', dir: [0, 1, 0], speed: 1 }],
      rules: [{ rule: 'spawnOnDeath', only: 'spark', count: 3, kind: 'ash', speed: [0.1, 0.2], life: [1, 1], inherit: 0.5 }] });
    await run(e, ps, 1, { emit: 100 });
    let c = await ps.counts();
    assert(c.alive === 300 && c.events === 100, JSON.stringify(c));
    const alive = await ps.readAlive();
    const kind = (i) => new Uint32Array(alive.data.buffer, alive.data.byteOffset + (i * alive.stride + 20) * 4, 1)[0];
    for (let i = 0; i < alive.count; i++) { assert(kind(i) === 1, 'child kind'); assert(field(alive, i, 5) > 0.3, 'child did not inherit the parent velocity'); }
    await run(e, ps, 3);
    c = await ps.counts();
    assert(c.alive === 300, 'children died early: ' + JSON.stringify(c));
    await e.shaders.check();
  },

  async 'particles v2: depth-sorted alpha drawing renders'() {
    const e = await engine(64, 64);
    const ps = new ParticleSystem(e, { label: 'sorted', capacity: 4096, sort: 'depth', blend: 'alpha', size: 0.3, shade: 'disc',
      emitters: [{ shape: 'sphere', radius: 0.5, life: 10, color: [1, 0.5, 0.2, 1] }], zrange: [0.1, 10] });
    const cam = e.canvas && (await import('../../lib/engine/camera.js')).Camera;
    const camera = new cam(); camera.lookAt([0, 0, 3], [0, 0, 0]);
    let rb = null;
    for (let f = 0; f < 3; f++) {
      const g = e.beginFrame({ frame: f, time: 0, dt: 0.1 }, camera);
      if (f === 0) ps.emit(500);
      ps.step(g, { dt: 0.1, frame: f });
      const hdr = g.texture('hdr');
      g.pass('draw', { color: [{ handle: hdr, clear: { r: 0, g: 0, b: 0, a: 1 } }] }, (pass) => ps.draw(pass));
      g.pass('out', { color: [{ handle: g.canvas }], reads: [hdr] }, (pass, ctx) => {
        const layout = e.layouts.get([{ texture: 'float' }, { sampler: 'filtering' }]);
        const p = e.shaders.fullscreen({ label: 'blit', layouts: [layout], targets: [e.canvasFormat], fs: `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;\n@fragment fn fs(i: VSOut) -> @location(0) vec4f { return textureSample(t, s, i.uv); }` });
        pass.setPipeline(p); pass.setBindGroup(0, g.bindGroup(layout, [hdr, e.samplers.linear])); pass.draw(3);
      });
      if (f === 2) rb = e.readback();
      e.endFrame(g);
    }
    const px = await rb;
    assert(mean(px, 0) > 5, 'nothing drawn: mean ' + mean(px, 0));
    await e.shaders.check();
  },

  async 'particles v2: texture emission places particles where the image is bright'() {
    const e = await engine(8, 8);
    const img = new Texture(e, { label: 'img', width: 16, height: 16, format: 'rgba8unorm', usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST });
    const px = new Uint8Array(16 * 16 * 4); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const i = (y * 16 + x) * 4; const on = x < 8 ? 255 : 0; px[i] = px[i + 1] = px[i + 2] = on; px[i + 3] = 255; }
    e.device.queue.writeTexture({ texture: img.gpu }, px, { bytesPerRow: 64 }, [16, 16]);
    const ps = new ParticleSystem(e, { label: 'tex', capacity: 4096, resources: { img },
      emitters: [{ shape: 'texture', tex: 'img', texMin: [-1, -1, 0], texMax: [1, 1, 0], life: 10 }] });
    await run(e, ps, 2, { emit: 400 });
    const alive = await ps.readAlive();
    assert(alive.count > 100, 'too few accepted: ' + alive.count);
    for (let i = 0; i < alive.count; i++) assert(field(alive, i, 0) < 0.01, `particle ${i} landed on the dark half at x = ${field(alive, i, 0)}`);
    await e.shaders.check();
  },
};
