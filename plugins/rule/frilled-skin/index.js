// rule/frilled-skin: grains held to a frilled skin in closed form (a post-phase rule that places every grain each frame).
// A ball pushed out by a domain-warped ridged multifractal: the ridges' crests stand up as thin curly leaves, a share of
// the grains fills each leaf down toward the base, a share fills a small solid core, and the noise drifts and the ball
// turns, so the frills ripple. Light it with the particle shadow (smoke shade, sort depth). See DESIGN.md.
export default {
  name: 'rule/frilled-skin',
  rules: {
    frilledSkin: {
      phase: 'post',
      doc: 'grains held to a frilled skin in closed form: every frame each grain sits on a ball of radius pushed out along its own direction by amp × a ridged multifractal (octaves, freq, read through a domain warp: warp, warpFreq) plus low lumps (lumps, lumpFreq); a fill share sits lower down its leaf (fillPow), a core share fills a solid ball (it casts the self-shadow), thick is the skin depth; speed drifts the noise (the ripple) and turn spins it about axis. Pair with blend premultiplied, sort depth, shade smoke and a shadow',
      params: {
        center: [0, 0, 0],
        axis: [0, 1, 0],        // the turn's axis
        radius: 0.7,            // the base ball
        amp: 0.9,               // how far the crests stand out, as a share of radius
        freq: 1.4,              // the frills' frequency over the unit sphere (lower: fewer, broader leaves)
        offset: [0, 0, 0],      // another set of frills
        speed: 0.15,            // the noise's drift per second (the ripple)
        turn: 0.05,             // radians per second about axis
        octaves: 4,             // ridged octaves (1..6)
        warp: 0.4,              // domain warp of the ridges (0: straight crests; 0.4: curly leaves; 0.6+: spiky)
        warpFreq: 1.3,
        lumps: 0.35,            // low-frequency lobes, as a share of radius (an irregular blob rather than a ball)
        lumpFreq: 1.1,
        fill: 0.15,             // share of grains set lower down their leaf (solid leaves; more: hazier)
        fillPow: 0.35,          // how far down: height × u^fillPow
        core: 0.1,              // share of grains filling the ball under the frills
        thick: 0.015,           // skin depth, as a share of the radius
      },
      wgsl: `let $hu = vec3f(rand1(p.seed ^ 0x5bd1e995u), rand1(p.seed ^ 0x27d4eb2fu), rand1(p.seed ^ 0x165667b1u));
    let $hv = vec3f(rand1(p.seed ^ 0xd3a2646cu), rand1(p.seed ^ 0xfd7046c5u), rand1(p.seed ^ 0xb55a4f09u));
    let $z = 1.0 - 2.0 * $hu.x; let $rr = sqrt(max(0.0, 1.0 - $z * $z)); let $ph = 6.2831853 * $hu.y;
    let $d0 = vec3f($rr * cos($ph), $rr * sin($ph), $z);
    let $pp = $d0 * R.freq + R.offset + vec3f(0.0, 0.0, F.time * R.speed);
    let $wv = vec3f(snoise3($pp * R.warpFreq + vec3f(5.1, 0.0, 0.0)), snoise3($pp * R.warpFreq + vec3f(0.0, 9.2, 0.0)), snoise3($pp * R.warpFreq + vec3f(0.0, 0.0, 3.7)));
    let $pw = $pp + $wv * R.warp;
    var $sum = 0.0; var $amp = 0.5; var $f = 1.0; var $w = 1.0;
    for (var $o = 0u; $o < 6u; $o++) {
      if (f32($o) < R.octaves) { let $nn = 1.0 - abs(snoise3($pw * $f)); let $vv = $nn * $nn * $w; $sum += $vv * $amp; $w = clamp($vv * 2.0, 0.0, 1.0); $f *= 2.0; $amp *= 0.5; }
    }
    let $lump = snoise3($d0 * R.lumpFreq + R.offset.zxy) * R.lumps;
    var $h = $sum;
    if ($hv.x < R.fill) { $h = $sum * pow($hv.y, R.fillPow); }
    var $r = R.radius * (1.0 + $lump + R.amp * $h) * (1.0 - R.thick * $hv.z);
    if ($hu.z < R.core) { $r = R.radius * (1.0 + $lump) * pow($hv.z, 0.33); }
    let $dr = rotate_axis($d0, normalize(R.axis + vec3f(0.0, 1e-7, 0.0)), F.time * R.turn);
    p.pos = R.center + $dr * max($r, 0.0);
    p.vel = vec3f(0.0);`,
    },
  },
};
