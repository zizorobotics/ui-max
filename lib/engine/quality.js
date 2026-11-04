// Quality tiers. A piece declares budgets per tier; the runner resolves one tier into plain numbers.
//   quality: { particles: { master: 4e6, web: 3e5, mobile: 4e4 }, scale: { master: 2, web: 1, mobile: 0.5 }, substeps: 2 }
// A key with a plain value is the same at every tier. Missing tiers fall back web → master.

export const TIERS = ['master', 'web', 'mobile'];

// GPU-time multipliers relative to this machine (RTX 5090), used by the compressor to predict
// whether a tier runs live on a target class. Calibrate by measuring on real devices.
export const COST_FACTORS = { master: 1, web: 8, mobile: 25 };
export const FRAME_BUDGET_MS = { master: 16.6, web: 16.6, mobile: 33 };

export function resolveQuality(def, tier = 'web') {
  const out = { tier };
  for (const [k, v] of Object.entries(def.quality ?? {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = v[tier] ?? v.web ?? v.master ?? Object.values(v)[0];
    else out[k] = v;
  }
  out.scale ??= 1;
  return out;
}

// a sensible default tier for the machine running the page (the URL ?tier= overrides)
export function autoTier(engine) {
  const ua = navigator.userAgentData;
  const mobile = ua?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (mobile) return 'mobile';
  // a discrete desktop GPU runs the master tier; everything else gets the web tier
  const big = engine?.limits?.maxBufferSize >= (1 << 30) && engine?.limits?.maxTextureDimension2D >= 16384;
  const discrete = /nvidia|amd|advanced micro/i.test(`${engine?.info?.vendor ?? ''} ${engine?.info?.description ?? ''}`);
  return big && discrete ? 'master' : 'web';
}
