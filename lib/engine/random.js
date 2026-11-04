// Seeded randomness for the CPU side: same seed, same piece, every time.

export function makeRng(seed = 1) {
  // sfc32, seeded through a splitmix-ish scramble
  let a = 0x9e3779b9 ^ seed, b = 0x243f6a88 + seed * 31, c = 0xb7e15162 ^ (seed << 7), d = 1;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  const r = (lo = 0, hi = 1) => lo + (hi - lo) * next();
  r.int = (lo, hi) => Math.floor(r(lo, hi + 1));
  r.pick = (arr) => arr[Math.floor(next() * arr.length)];
  r.chance = (p) => next() < p;
  r.gauss = (mu = 0, sd = 1) => { // Box–Muller
    const u = 1 - next(), v = next();
    return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return r;
}

// simplex noise (Gustavson), seeded permutation. noise2(x,y), noise3(x,y,z) in -1..1;
// noise3d(x,y,z) → [value, d/dx, d/dy, d/dz]: smooth 3D simplex noise with its exact gradient. It uses the kernel
//   (0.5 − r²)⁴, which vanishes on every simplex face, so the field and its gradient are continuous everywhere (noise3
//   keeps the classic 0.6, whose small jumps at simplex faces the noise drivers were tuned with); range about ±1.
// curl3(x,y,z) → [vx, vy, vz]: the curl of three offset noise3d fields (the convention of the WGSL curl3: potential
//   (n(p), n(p + [31.7,0,0]), n(p + [0,57.3,0]))), divergence-free to rounding, from three gradient evaluations.
// Both take an optional `out` array so a hot loop allocates nothing.
export function makeNoise(seed = 1) {
  const rng = makeRng(seed * 7919 + 13);
  const p = new Uint8Array(256).map((_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  const perm = new Uint8Array(512), pm12 = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm12[i] = perm[i] % 12; }
  const G = [1,1,0, -1,1,0, 1,-1,0, -1,-1,0, 1,0,1, -1,0,1, 1,0,-1, -1,0,-1, 0,1,1, 0,-1,1, 0,1,-1, 0,-1,-1];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6, F3 = 1 / 3, G3 = 1 / 6;

  function noise2(xin, yin) {
    const s = (xin + yin) * F2, i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2, x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0, tt, g;
    tt = 0.5 - x0 * x0 - y0 * y0; if (tt > 0) { g = pm12[ii + perm[jj]] * 3; tt *= tt; n += tt * tt * (G[g] * x0 + G[g + 1] * y0); }
    tt = 0.5 - x1 * x1 - y1 * y1; if (tt > 0) { g = pm12[ii + i1 + perm[jj + j1]] * 3; tt *= tt; n += tt * tt * (G[g] * x1 + G[g + 1] * y1); }
    tt = 0.5 - x2 * x2 - y2 * y2; if (tt > 0) { g = pm12[ii + 1 + perm[jj + 1]] * 3; tt *= tt; n += tt * tt * (G[g] * x2 + G[g + 1] * y2); }
    return 70 * n;
  }

  function noise3(xin, yin, zin) {
    const s = (xin + yin + zin) * F3, i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
    const t = (i + j + k) * G3, x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
    const ii = i & 255, jj = j & 255, kk = k & 255;
    let n = 0, tt, g;
    tt = 0.6 - x0 * x0 - y0 * y0 - z0 * z0; if (tt > 0) { g = pm12[ii + perm[jj + perm[kk]]] * 3; tt *= tt; n += tt * tt * (G[g] * x0 + G[g + 1] * y0 + G[g + 2] * z0); }
    tt = 0.6 - x1 * x1 - y1 * y1 - z1 * z1; if (tt > 0) { g = pm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3; tt *= tt; n += tt * tt * (G[g] * x1 + G[g + 1] * y1 + G[g + 2] * z1); }
    tt = 0.6 - x2 * x2 - y2 * y2 - z2 * z2; if (tt > 0) { g = pm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3; tt *= tt; n += tt * tt * (G[g] * x2 + G[g + 1] * y2 + G[g + 2] * z2); }
    tt = 0.6 - x3 * x3 - y3 * y3 - z3 * z3; if (tt > 0) { g = pm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3; tt *= tt; n += tt * tt * (G[g] * x3 + G[g + 1] * y3 + G[g + 2] * z3); }
    return 32 * n;
  }

  // smooth simplex noise with its gradient: each corner adds t⁴ (g·x) with t = 0.5 − |x|², so its derivative is
  // t⁴ g − 8 t³ (g·x) x; 76 scales the sum to about ±1
  function noise3d(xin, yin, zin, out = [0, 0, 0, 0]) {
    const s = (xin + yin + zin) * F3, i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
    const t = (i + j + k) * G3, x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    const ii = i & 255, jj = j & 255, kk = k & 255;
    let n = 0, dx = 0, dy = 0, dz = 0;
    const corner = (x, y, z, gi) => {
      const tt = 0.5 - x * x - y * y - z * z;
      if (tt <= 0) return;
      const g = pm12[gi] * 3, gx = G[g], gy = G[g + 1], gz = G[g + 2];
      const dot = gx * x + gy * y + gz * z, t2 = tt * tt, t4 = t2 * t2, k8 = 8 * t2 * tt * dot;
      n += t4 * dot; dx += t4 * gx - k8 * x; dy += t4 * gy - k8 * y; dz += t4 * gz - k8 * z;
    };
    corner(x0, y0, z0, ii + perm[jj + perm[kk]]);
    corner(x0 - i1 + G3, y0 - j1 + G3, z0 - k1 + G3, ii + i1 + perm[jj + j1 + perm[kk + k1]]);
    corner(x0 - i2 + 2 * G3, y0 - j2 + 2 * G3, z0 - k2 + 2 * G3, ii + i2 + perm[jj + j2 + perm[kk + k2]]);
    corner(x0 - 1 + 3 * G3, y0 - 1 + 3 * G3, z0 - 1 + 3 * G3, ii + 1 + perm[jj + 1 + perm[kk + 1]]);
    out[0] = 76 * n; out[1] = 76 * dx; out[2] = 76 * dy; out[3] = 76 * dz;
    return out;
  }

  // divergence-free flow: curl of the potential (n(p), n(p + o1), n(p + o2)), o1 = [31.7, 0, 0], o2 = [0, 57.3, 0]
  const ga = [0, 0, 0, 0], gb = [0, 0, 0, 0], gc = [0, 0, 0, 0];
  function curl3(x, y, z, out = [0, 0, 0]) {
    noise3d(x, y, z, ga); noise3d(x + 31.7, y, z, gb); noise3d(x, y + 57.3, z, gc);
    out[0] = gc[2] - gb[3];   // ∂ψz/∂y − ∂ψy/∂z
    out[1] = ga[3] - gc[1];   // ∂ψx/∂z − ∂ψz/∂x
    out[2] = gb[1] - ga[2];   // ∂ψy/∂x − ∂ψx/∂y
    return out;
  }

  return { noise2, noise3, noise3d, curl3 };
}
