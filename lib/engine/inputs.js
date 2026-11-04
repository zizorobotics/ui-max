// Inputs: what the viewer does, as numbers a piece reads every frame: pointer, scroll, viewport, visibility, audio.
// Three sources, one snapshot shape:
//   live     DOM events on the page (the preview, a website)
//   script   inputs written as data, every value a number or a driver (a bot cannot scroll a page or move a mouse,
//            so it writes the scroll as a keys curve and captures the piece deterministically)
//   replay   a recording made live ({ fps, frames: [snapshot, …] }), frame by frame
// Drivers read a snapshot as "input.pointer.x" (in `over` or in an expression); shaders read four vec4s of the frame
// uniforms: F.pointer (x, y, down, inside), F.motion (vx, vy, speed, clicks), F.scroll (progress, page, velocity,
// visible), F.audio (level, bass, mid, treble). Positions are 0..1 over the canvas, y down; velocities per second.
//
//   snapshot = { pointer: { x, y, down, inside, vx, vy, speed, clicks }, scroll: { progress, page, velocity, visible },
//                viewport: { width, height, dpr, aspect }, visible, audio: { level, bass, mid, treble, beat } }
//   scroll.progress: how far the canvas has travelled through the viewport (0 = its top meets the bottom edge,
//   1 = its bottom leaves the top edge); scroll.page: the document's scroll 0..1; scroll.visible: the canvas's share in view.
//
// Audio: { src } plays and analyses a file (live: on the first click, browsers need a gesture; script/capture: the
// file is decoded and analysed offline per frame, so captures are deterministic), or { mic: true } live only. The
// same analysis runs on both paths: RMS level and three bands (20–250, 250–2000, 2000–8000 Hz), each 0..1, plus beat.

const neutral = () => ({
  pointer: { x: 0.5, y: 0.5, down: 0, inside: 0, vx: 0, vy: 0, speed: 0, clicks: 0 },
  scroll: { progress: 0, page: 0, velocity: 0, visible: 1 },
  viewport: { width: 0, height: 0, dpr: 1, aspect: 1 }, visible: 1,
  audio: { level: 0, bass: 0, mid: 0, treble: 0, beat: 0 },
});
const clone = (s) => JSON.parse(JSON.stringify(s));
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
// the same run's clock at another frame
function shiftClock(c, frame) {
  const fps = c.fps || 30, loop = c.loop || 0;
  return { ...c, frame, time: frame / fps, phase: loop ? (((frame % loop) + loop) % loop) / loop : 0 };
}

export const INPUT_UNIFORM_FLOATS = 16;
// a snapshot → the 16 floats beginFrame writes after the frame block (F.pointer, F.motion, F.scroll, F.audio)
export function inputUniforms(s, out = new Float32Array(INPUT_UNIFORM_FLOATS)) {
  const p = s?.pointer ?? {}, sc = s?.scroll ?? {}, a = s?.audio ?? {};
  out.set([num(p.x, 0.5), num(p.y, 0.5), num(p.down), num(p.inside), num(p.vx), num(p.vy), num(p.speed), num(p.clicks),
    num(sc.progress), num(sc.page), num(sc.velocity), num(sc.visible, 1), num(a.level), num(a.bass), num(a.mid), num(a.treble)]);
  return out;
}

// ---- audio analysis: the same numbers live and offline ---------------------------------------------------------
const FFT_N = 2048;
const HANN = Float32Array.from({ length: FFT_N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_N - 1)));
function fftMag(input) {
  const n = FFT_N, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (input[i] ?? 0) * HANN[i];
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k], br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi; re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  const mag = new Float32Array(n / 2);
  for (let k = 0; k < n / 2; k++) mag[k] = Math.hypot(re[k], im[k]) / (n / 4);
  return mag;
}
const squash = (x, k) => 1 - Math.exp(-k * x);   // a soft knee: loud music saturates near 1 instead of clipping
// samples: FFT_N mono floats around the moment; → { level, bass, mid, treble } each 0..1
export function analyseAudio(samples, sampleRate) {
  let s2 = 0; for (let i = 0; i < samples.length; i++) s2 += samples[i] * samples[i];
  const rms = Math.sqrt(s2 / Math.max(1, samples.length));
  const mag = fftMag(samples), hz = sampleRate / FFT_N;
  const band = (lo, hi) => { let e = 0, c = 0; for (let k = Math.max(1, Math.floor(lo / hz)); k <= Math.min(mag.length - 1, Math.ceil(hi / hz)); k++) { e += mag[k] * mag[k]; c++; } return Math.sqrt(e / Math.max(1, c)); };
  return { level: squash(rms * Math.SQRT2, 3), bass: squash(band(20, 250), 6), mid: squash(band(250, 2000), 10), treble: squash(band(2000, 8000), 16) };
}
// onset: level above its recent average by a margin, at most every `gap` seconds
function beatTracker() {
  let avg = 0, last = -1e9;
  return (level, time) => { const hit = level > avg * 1.35 + 0.04 && time - last > 0.18; avg += (level - avg) * 0.08; if (hit) last = time; return hit ? 1 : 0; };
}

// decode a file and analyse every frame offline: deterministic audio features for captures and seeking
export async function analyseAudioFile(url, { fps = 30, frames = null, gain = 1 } = {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`inputs: audio "${url}" → HTTP ${res.status}`);
  const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await res.arrayBuffer());
  const sr = buf.sampleRate, ch = buf.numberOfChannels, len = buf.length;
  const mono = new Float32Array(len);
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) mono[i] += (d[i] * gain) / ch; }
  const n = frames ?? Math.ceil((len / sr) * fps);
  const out = [], beat = beatTracker(), win = new Float32Array(FFT_N);
  for (let f = 0; f < n; f++) {
    const centre = Math.round((f / fps) * sr);
    for (let i = 0; i < FFT_N; i++) { const j = centre - FFT_N / 2 + i; win[i] = j >= 0 && j < len ? mono[j] : 0; }
    const a = analyseAudio(win, sr);
    out.push({ ...a, beat: beat(a.level, f / fps) });
  }
  return { fps, frames: out, duration: len / sr };
}

// ---- the inputs of one running piece -----------------------------------------------------------------------
export class Inputs {
  // canvas: the piece's canvas; fps; source: 'live' | 'script' | 'replay'; script: the document's inputs (values or
  // drivers); recording: { fps, frames }; drivers: the piece's DriverSet (script values); smoothing: pointer seconds
  constructor({ canvas = null, fps = 30, source = 'live', script = null, recording = null, drivers = null, smoothing = 0.06 } = {}) {
    // the replay's recording is kept as `replay`: a `recording` field would hide the recording() method
    this.canvas = canvas; this.fps = fps; this.source = source; this.script = script; this.replay = recording; this.drivers = drivers;
    this.smoothing = smoothing; this.state = neutral(); this.raw = { x: 0.5, y: 0.5, down: 0, inside: 0, clicks: 0 };
    this.frames = recording?.frames ?? null; this.rec = null; this.audioFrames = null; this.live = null; this.prev = null;
    if (source === 'replay' && !this.frames) throw new Error('inputs: replay needs a recording { fps, frames: [...] }');
    if (source === 'live' && typeof window !== 'undefined') this.attach();
  }
  // ---- live sources ----
  attach() {
    if (this.listeners || !this.canvas) return;
    const c = this.canvas, r = this.raw;
    const at = (e) => { const b = c.getBoundingClientRect(); r.x = (e.clientX - b.left) / Math.max(1, b.width); r.y = (e.clientY - b.top) / Math.max(1, b.height); r.inside = r.x >= 0 && r.x <= 1 && r.y >= 0 && r.y <= 1 ? 1 : 0; };
    const L = {
      pointermove: (e) => at(e), pointerdown: (e) => { at(e); r.down = 1; r.clicks++; this.audioGesture?.(); }, pointerup: () => { r.down = 0; },
      pointerleave: () => { r.inside = 0; r.down = 0; }, pointercancel: () => { r.down = 0; },
    };
    for (const [k, f] of Object.entries(L)) window.addEventListener(k, f, { passive: true });
    this.listeners = L;
  }
  detach() { if (!this.listeners) return; for (const [k, f] of Object.entries(this.listeners)) window.removeEventListener(k, f); this.listeners = null; this.live?.stop?.(); }
  readPage() {
    if (typeof window === 'undefined') return { progress: 0, page: 0, visible: 1, width: 0, height: 0, dpr: 1, pageVisible: 1 };
    const vh = window.innerHeight, vw = window.innerWidth, b = this.canvas?.getBoundingClientRect?.() ?? { top: 0, height: vh, left: 0, width: vw };
    const doc = document.documentElement, max = Math.max(1, doc.scrollHeight - vh);
    const visH = Math.max(0, Math.min(b.top + b.height, vh) - Math.max(b.top, 0)), visW = Math.max(0, Math.min(b.left + b.width, vw) - Math.max(b.left, 0));
    return { progress: Math.min(1, Math.max(0, (vh - b.top) / (vh + b.height))), page: Math.min(1, Math.max(0, window.scrollY / max)),
      visible: b.width * b.height > 0 ? (visH * visW) / (b.width * b.height) : 0, width: vw, height: vh, dpr: window.devicePixelRatio || 1,
      pageVisible: document.visibilityState === 'visible' ? 1 : 0 };
  }
  // ---- audio ----
  // { src, gain } or { mic: true }: live playback/microphone analysis; with a script/replay source the file is analysed offline
  async audio(spec) {
    if (!spec) return;
    if (this.source !== 'live' && spec.src) { this.audioFrames = (await analyseAudioFile(spec.src, { fps: this.fps, gain: spec.gain ?? 1 })).frames; return; }
    if (typeof AudioContext === 'undefined') return;
    const start = async () => {
      if (this.live) return;
      const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = FFT_N;
      let node, el = null, stream = null;
      if (spec.mic) { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); node = ac.createMediaStreamSource(stream); }
      else { el = new Audio(spec.src); el.loop = spec.loop ?? true; el.crossOrigin = 'anonymous'; node = ac.createMediaElementSource(el); node.connect(ac.destination); await el.play(); }
      node.connect(an);
      const buf = new Float32Array(FFT_N), beat = beatTracker();
      this.live = { read: () => { an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i++) buf[i] *= spec.gain ?? 1; const a = analyseAudio(buf, ac.sampleRate); return { ...a, beat: beat(a.level, ac.currentTime) }; },
        stop: () => { el?.pause(); stream?.getTracks().forEach((t) => t.stop()); ac.close(); } };
    };
    this.audioGesture = () => { start().catch((e) => console.warn('[inputs] audio:', e.message)); this.audioGesture = null; };
  }
  // ---- per frame ----
  // the snapshot for frame `frame` (clock: that frame's clock, for script drivers); velocities from the previous frame
  sample(frame, clock) {
    const dt = 1 / this.fps;
    let s;
    if (this.source === 'replay') s = clone(this.frames[Math.min(frame, this.frames.length - 1)] ?? neutral());
    else if (this.source === 'script') s = this.scripted(frame, clock);
    else {
      s = clone(this.state);
      const pg = this.readPage(), r = this.raw, k = this.smoothing > 0 ? 1 - Math.exp(-dt / this.smoothing) : 1;
      const px = s.pointer.x + (r.x - s.pointer.x) * k, py = s.pointer.y + (r.y - s.pointer.y) * k;
      s.pointer = { ...s.pointer, x: px, y: py, down: r.down, inside: r.inside, clicks: r.clicks };
      s.scroll = { progress: pg.progress, page: pg.page, visible: pg.visible, velocity: 0 };
      s.viewport = { width: pg.width, height: pg.height, dpr: pg.dpr, aspect: pg.width / Math.max(1, pg.height) }; s.visible = pg.pageVisible;
      if (this.live) s.audio = this.live.read();
    }
    if (this.audioFrames && this.source !== 'replay') s.audio = { ...(this.audioFrames[Math.min(frame, this.audioFrames.length - 1)] ?? s.audio) };
    // velocities: a script knows its previous frame exactly (seeking = playback); live input uses the previous
    // sampled frame (consecutive frames only; after a jump it starts at rest)
    const p = this.source === 'script' ? (frame > 0 ? this.scripted(frame - 1, clock ? shiftClock(clock, frame - 1) : null) : null)
      : this.prev && this.prev.frame === frame - 1 ? this.prev.s : null;
    if (this.source !== 'replay' || s.pointer.vx == null) {
      s.pointer.vx = p ? (s.pointer.x - p.pointer.x) / dt : 0; s.pointer.vy = p ? (s.pointer.y - p.pointer.y) / dt : 0;
      s.pointer.speed = Math.hypot(s.pointer.vx, s.pointer.vy);
      s.scroll.velocity = p ? (s.scroll.progress - p.scroll.progress) / dt : 0;
    }
    this.prev = { frame, s }; this.state = s;
    if (this.rec && this.recOn) this.rec.frames.push(clone(s));
    return s;
  }
  // a frame's snapshot without disturbing the running state (followers integrating over past frames)
  at(frame, clock) {
    if (this.source === 'replay') return this.frames[Math.min(frame, this.frames.length - 1)] ?? neutral();
    if (this.source === 'script') return this.scripted(frame, clock ? shiftClock(clock, frame) : null);
    return this.state;
  }
  scripted(frame, clock) {
    const s = neutral(), sc = this.script ?? {}, D = this.drivers;
    const c = clock ?? { frame, time: frame / this.fps, dt: 1 / this.fps, phase: 0, fps: this.fps, params: {} };
    const v = (x) => (D ? D.value(x, c, c.params) : x);
    for (const group of ['pointer', 'scroll', 'audio']) for (const [k, x] of Object.entries(sc[group] ?? {})) if (k !== 'src' && k !== 'gain' && k !== 'mic' && k !== 'loop') s[group][k] = num(v(x), s[group][k]);
    if (sc.visible != null) s.visible = num(v(sc.visible), 1);
    if (sc.viewport) Object.assign(s.viewport, sc.viewport);
    return s;
  }
  // ---- record / replay ----
  // record(true) starts a fresh recording; record(false) stops it and keeps it for recording()
  record(on = true) { if (on) this.rec = { fps: this.fps, frames: [] }; this.recOn = !!on; return this; }
  recording() { return this.rec ? { fps: this.rec.fps, frames: this.rec.frames.filter((f) => f != null) } : null; }
}
