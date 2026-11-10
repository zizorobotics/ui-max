// Sound: every effect is synthesised in the browser (square, triangle and noise voices with short envelopes, then
// crushed to a few bits), so the game ships no audio files. Browsers allow sound only after a key or a click:
// unlock() is called from the first key press. stats counts what was asked for, heard or not (the checks read it).

const CRUSH_LEVELS = 12;

export function createSound(M) {
  let ac = null, master = null, noiseBuf = null;
  const stats = { asked: 0, played: 0, last: '' };

  function setVolume() { if (master) master.gain.value = (M.mute ? 0 : M.volume) * 0.9; }

  function unlock() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return true; }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return false;
    ac = new AC();
    master = ac.createGain();
    // a staircase curve: the 8-bit crunch
    const crush = ac.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) { const x = (i / (curve.length - 1)) * 2 - 1; curve[i] = Math.round(x * CRUSH_LEVELS) / CRUSH_LEVELS; }
    crush.curve = curve;
    master.connect(crush); crush.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let s = 22222;
    for (let i = 0; i < data.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; data[i] = s / 2147483648 - 1; }
    setVolume();
    return true;
  }

  // a pitched voice: from f0 to f1 over dur seconds
  function tone({ type = 'square', f0, f1 = f0, dur = 0.1, gain = 0.25, when = 0, attack = 0.004, vibrato = 0 }) {
    const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (vibrato) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 9; lg.gain.value = vibrato; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.02); }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  // a burst of noise through a filter that slides from f0 to f1
  function noise({ f0 = 2000, f1 = f0, dur = 0.08, gain = 0.25, when = 0, kind = 'lowpass', q = 0.8 }) {
    const t = ac.currentTime + when, src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    flt.type = kind; flt.Q.value = q;
    flt.frequency.setValueAtTime(Math.max(30, f0), t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(Math.max(0.0002, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  // the effects. k is a loudness 0..1 (a speed, a distance), n a counter for alternating.
  const SFX = {
    step: (k, n = 0) => noise({ f0: n % 2 ? 1500 : 1900, f1: 700, dur: 0.035, gain: 0.07, kind: 'bandpass', q: 2 }),
    jump: () => tone({ f0: 210, f1: 640, dur: 0.13, gain: 0.16 }),
    land: (k) => { tone({ type: 'triangle', f0: 150, f1: 48, dur: 0.12, gain: 0.2 + 0.3 * k }); noise({ f0: 900, f1: 200, dur: 0.07, gain: 0.08 + 0.12 * k }); },
    bump: (k) => tone({ f0: 120, f1: 80, dur: 0.06, gain: 0.1 + 0.1 * k }),
    head: () => tone({ f0: 190, f1: 120, dur: 0.07, gain: 0.16 }),
    block: (k) => { tone({ type: 'triangle', f0: 95, f1: 36, dur: 0.22, gain: 0.5 * k }); noise({ f0: 500, f1: 90, dur: 0.16, gain: 0.3 * k }); },
    hit: () => { noise({ f0: 4000, f1: 300, dur: 0.3, gain: 0.4 }); tone({ f0: 420, f1: 70, dur: 0.32, gain: 0.25 }); },
    fell: () => tone({ f0: 900, f1: 90, dur: 1.1, gain: 0.2, vibrato: 14 }),
    respawn: () => { [523, 659, 784].forEach((f, i) => tone({ f0: f, dur: 0.07, gain: 0.14, when: i * 0.065 })); },
    cleared: () => { tone({ f0: 1319, dur: 0.06, gain: 0.12 }); tone({ f0: 1760, dur: 0.1, gain: 0.12, when: 0.06 }); },
    melt: () => tone({ type: 'triangle', f0: 700, f1: 180, dur: 0.5, gain: 0.07 }),
    tick: () => tone({ f0: 1200, dur: 0.02, gain: 0.05 }),
  };

  function play(name, k = 1, n = 0) {
    stats.asked++; stats.last = name;
    if (!ac || ac.state !== 'running' || !SFX[name] || k <= 0.01) return false;
    SFX[name](Math.min(1, k), n);
    stats.played++;
    return true;
  }

  return {
    unlock, play, setVolume, stats,
    // an event from the physics. near: 1 at the player's feet, falling toward 0 with distance.
    on(ev, near = 1) {
      switch (ev.type) {
        case 'step': return play('step', 1, ev.n);
        case 'jump': return play('jump');
        case 'land': return ev.speed > 1.5 ? play('land', Math.min(1, ev.speed / 12)) : false;
        case 'bump': return play('bump', Math.min(1, ev.speed / 4));
        case 'head': return play('head');
        case 'blockLand': return play('block', Math.min(1, ev.speed / 9) * Math.min(1, 0.4 + ev.size) * (0.25 + 0.75 * near));
        case 'hit': return play('hit');
        case 'fell': return play('fell');
        case 'respawn': return play('respawn');
        case 'cleared': return play('cleared');
        case 'melt': return play('melt', 0.3 + 0.7 * near);
        default: return false;
      }
    },
    get ready() { return !!ac && ac.state === 'running'; },
  };
}
