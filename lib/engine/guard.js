// The runtime guard: safety by the machine, freedom by the prompt. A piece may ask for anything; the engine answers
// with numbers when a request would hurt the machine, and steps in when a running piece does.
//   budgets per tier: particles, GPU memory the engine allocates (buffers and textures), texture size, frame time.
//     A request past a budget is refused before anything is allocated, with a spec-sheet message saying what was
//     asked, what the tier allows and how to fit. `quality.heavy: "why"` doubles the caps for a justified master piece.
//   watchdog: a live piece whose GPU frame runs past 3× its budget for a few frames is throttled (every other frame);
//     a frame past 200 ms pauses it with a message (Windows resets the GPU at 2 s). Captures are never throttled; the
//     slow frames are reported.
//   device loss: three resets within a minute and the piece stops instead of crashing the GPU again.
//   loops: WGSL with a `loop {}` or `while (true)` whose body has no break or return is refused at compile time.
//
// engine.guard.report() → { tier, budgets, used, slowFrames, worstMs, state } (the inspect tool and bots read it).

const MB = 1 << 20, GB = 1 << 30;
export const BUDGETS = {
  // frameMs: the GPU time a frame may take (master ≈ the user's 80% rule on the 5090; web and mobile: 60 / 30 fps headroom)
  master: { particles: 16_000_000, gpuBytes: 8 * GB, textureSize: 16384, frameMs: 13 },
  web: { particles: 2_000_000, gpuBytes: 1.5 * GB, textureSize: 8192, frameMs: 12 },
  mobile: { particles: 300_000, gpuBytes: 384 * MB, textureSize: 4096, frameMs: 24 },
};
// caps: a ceiling laid over a tier's budget (the lower of the two wins) for runs nobody watches. `bot` is what every bot
// capture gets (tools/capture.mjs --caps bot, the default): room for any template in the library, not for a runaway piece.
export const CAPS = {
  bot: { particles: 6_000_000, gpuBytes: 4 * GB, textureSize: 4096, frameMs: 13 },
};
// captureStopMs / captureStopFrames: a capture is never throttled, but a frame past captureStopMs that many times in a row
// stops it (the capture fails with the message) instead of holding the card at full load until the driver resets it
export const WATCHDOG = { throttleFactor: 3, throttleFrames: 5, pauseMs: 200, lossLimit: 3, lossWindowMs: 60_000, captureStopMs: 600, captureStopFrames: 3 };

export class BudgetError extends Error { constructor(msg) { super(msg); this.name = 'BudgetError'; } }

const fmtBytes = (b) => (b >= GB ? `${(b / GB).toFixed(2)} GB` : `${(b / MB).toFixed(1)} MB`);
const fmtN = (n) => Math.round(n).toLocaleString('en-US');

export class Guard {
  constructor(engine, { tier = 'master', heavy = null } = {}) {
    this.engine = engine; this.used = { gpuBytes: 0, particles: 0 }; this.slowFrames = 0; this.worstMs = 0; this.state = 'running';
    this.over = 0; this.skip = false; this.losses = []; this.messages = []; this.caps = null; this.captureOver = 0;
    this.setTier(tier, { heavy });
  }
  setTier(tier, { heavy = null } = {}) {
    const b = BUDGETS[tier] ?? BUDGETS.master;
    this.tier = BUDGETS[tier] ? tier : 'master'; this.heavy = heavy || null;
    const k = this.heavy && this.tier === 'master' ? 2 : 1;
    this.budget = { ...b, particles: b.particles * k, gpuBytes: b.gpuBytes * k };
    if (this.heavy) console.info(`[guard] heavy master piece (${this.heavy}): caps doubled`);
    if (this.caps) this.cap(this.caps);
    return this;
  }
  // a ceiling over the tier (CAPS[name]): the lower number wins for every budget; heavy does not lift it
  cap(name) {
    const c = CAPS[name];
    if (!c) throw new Error(`guard: no caps "${name}" (have ${Object.keys(CAPS).join(', ')})`);
    this.caps = name;
    this.budget = { particles: Math.min(this.budget.particles, c.particles), gpuBytes: Math.min(this.budget.gpuBytes, c.gpuBytes),
      textureSize: Math.min(this.budget.textureSize, c.textureSize), frameMs: Math.min(this.budget.frameMs, c.frameMs) };
    return this;
  }
  get where() { return this.caps ? `${this.tier} tier under ${this.caps} caps` : `${this.tier} tier`; }
  // ---- admission (before allocating) ----
  admitBytes(bytes, label = '?') {
    const b = this.budget;
    if (this.used.gpuBytes + bytes > b.gpuBytes) {
      throw new BudgetError(`over budget (${this.where}): "${label}" needs ${fmtBytes(bytes)} of GPU memory; ${fmtBytes(this.used.gpuBytes)} is in use and the ${this.caps ? 'caps allow' : 'tier allows'} ${fmtBytes(b.gpuBytes)}. ` +
        'Use smaller textures or fewer particles for this tier (quality.scale, quality.particles), or mark a master piece quality.heavy: "why".');
    }
    this.used.gpuBytes += bytes;
    return bytes;
  }
  releaseBytes(bytes) { this.used.gpuBytes = Math.max(0, this.used.gpuBytes - (bytes || 0)); }
  admitTexture(width, height, label = '?') {
    const lim = Math.min(this.budget.textureSize, this.engine.limits?.maxTextureDimension2D ?? Infinity);
    if (width > lim || height > lim) throw new BudgetError(`over budget (${this.where}): texture "${label}" is ${width}×${height}; the ${this.caps ? 'caps allow' : 'tier allows'} ${lim} px a side. Render smaller and scale up, or tile it.`);
  }
  admitParticles(n, label = '?') {
    const b = this.budget;
    if (this.used.particles + n > b.particles) {
      throw new BudgetError(`over budget (${this.where}): "${label}" asks for ${fmtN(n)} particles; ${fmtN(this.used.particles)} exist and the ${this.caps ? 'caps allow' : 'tier allows'} ${fmtN(b.particles)}. ` +
        'Set quality.particles per tier ({ master, web, mobile }) and size systems from ctx.q.particles, or mark a master piece quality.heavy: "why".');
    }
    this.used.particles += n;
    return n;
  }
  releaseParticles(n) { this.used.particles = Math.max(0, this.used.particles - (n || 0)); }

  // ---- watchdog: called once per live frame with the latest GPU time; returns 'run' | 'skip' | 'pause' ----
  frame(gpuMs, { capture = false } = {}) {
    if (this.state === 'paused' || this.state === 'stopped') return 'pause';
    if (!(gpuMs >= 0)) return 'run';
    const b = this.budget.frameMs;
    if (gpuMs > this.worstMs) this.worstMs = gpuMs;
    if (gpuMs > b) this.slowFrames++;
    if (capture) {
      // never throttled, but a frame past captureStopMs that many times in a row stops the capture: the card is not held
      // at full load by a process too heavy for it (the runner fails the capture with this message)
      this.captureOver = gpuMs > WATCHDOG.captureStopMs ? this.captureOver + 1 : 0;
      if (this.captureOver >= WATCHDOG.captureStopFrames) {
        this.state = 'stopped';
        this.note(`stopped: ${this.captureOver} frames in a row took over ${WATCHDOG.captureStopMs} ms of GPU time in a capture (the budget is ${b} ms a frame): the process is too heavy for the card; cut particles, taps, passes or resolution`);
        return 'pause';
      }
      return 'run';
    }
    if (gpuMs > WATCHDOG.pauseMs) return this.pause(`a frame took ${gpuMs.toFixed(0)} ms of GPU time (budget ${b} ms, pause at ${WATCHDOG.pauseMs} ms)`);
    this.over = gpuMs > b * WATCHDOG.throttleFactor ? this.over + 1 : 0;
    if (this.over >= WATCHDOG.throttleFrames && this.state !== 'throttled') { this.state = 'throttled'; this.note(`throttled: ${this.over} frames over ${WATCHDOG.throttleFactor}× the ${b} ms budget; drawing every other frame`); }
    else if (this.state === 'throttled' && this.over === 0 && gpuMs < b) { this.state = 'running'; this.note('back to full rate'); }
    if (this.state === 'throttled') { this.skip = !this.skip; return this.skip ? 'skip' : 'run'; }
    return 'run';
  }
  pause(reason) { this.state = 'paused'; this.note(`paused: ${reason}`); return 'pause'; }
  resume() { if (this.state !== 'stopped') { this.state = 'running'; this.over = 0; } }
  // device loss: true when the engine may recover once more
  lost(now = Date.now()) {
    this.losses = this.losses.filter((t) => now - t < WATCHDOG.lossWindowMs); this.losses.push(now);
    if (this.losses.length >= WATCHDOG.lossLimit) { this.state = 'stopped'; this.note(`stopped: the GPU was reset ${this.losses.length} times within a minute while this piece ran`); return false; }
    return true;
  }
  note(msg) { this.messages.push(msg); if (this.messages.length > 50) this.messages.shift(); console.warn(`[guard] ${msg}`); this.onNote?.(msg); }
  report() { return { tier: this.tier, caps: this.caps, heavy: this.heavy, budgets: this.budget, used: { ...this.used }, slowFrames: this.slowFrames, worstMs: +this.worstMs.toFixed(2), state: this.state, messages: this.messages.slice(-10) }; }
}

// WGSL: refuse loops that can never end. `loop { … }` and `while (true) { … }` must contain a break or a return
// (a nested loop's break does not count for the outer one). Comments are ignored. Returns null or a message.
export function checkLoops(code) {
  const src = code.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length)).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const re = /\bloop\s*\{|\bwhile\s*\(\s*true\s*\)\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    const open = m.index + m[0].length - 1;
    let depth = 0, end = -1;
    for (let i = open; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) { end = i; break; } }
    if (end < 0) continue;   // unbalanced: the compiler will say so
    // strip nested loops' bodies: their breaks belong to them
    let body = src.slice(open + 1, end);
    for (let guard = 0; guard < 64; guard++) {
      const inner = /\b(loop\s*\{|while\s*\([^)]*\)\s*\{|for\s*\([^)]*\)\s*\{)/.exec(body);
      if (!inner) break;
      const o = inner.index + inner[0].length - 1; let d = 0, e = -1;
      for (let i = o; i < body.length; i++) { if (body[i] === '{') d++; else if (body[i] === '}' && --d === 0) { e = i; break; } }
      if (e < 0) break;
      body = body.slice(0, inner.index) + ' '.repeat(e + 1 - inner.index) + body.slice(e + 1);
    }
    if (!/\b(break|return)\b/.test(body)) {
      const line = src.slice(0, m.index).split('\n').length;
      return `line ${line}: "${m[0].replace(/\s+/g, ' ')}" has no break or return, so it never ends and the GPU would hang until the driver resets it. Bound it: for (var i = 0u; i < 64u; i++) { … }, or break when done.`;
    }
  }
  return null;
}
