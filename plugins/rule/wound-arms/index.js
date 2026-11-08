// rule/wound-arms: a disc of dust laid by noise and wound into trailing spiral arms at birth, in closed form, as a disc
// that turns faster inside than out would have wound it (a flat rotation curve turns radius r by wind / r). See DESIGN.md.
export default {
  name: 'rule/wound-arms',
  rules: {
    woundArms: {
      phase: 'emit',
      doc: 'spiral arms from the first frame: each grain born in a disc about axis reads a noise pattern turned back by wind / r (a flat rotation curve run backwards), so its colour lies in trailing arms (floor between them); also a thin disc (thick, bulge) and a brightness falling with radius (fall); wind > 0 trails a disc turning right-handed about axis, as orbit and vortex turn it',
      params: {
        axis: [0, 1, 0],      // the disc's axis (the turning axis)
        center: [0, 0, 0],
        wind: 2,              // how far the past turning went: radians × radius (a ring of radius r turned wind / r)
        rmin: 0.12,           // the radius below which the turning stops growing (the core)
        scale: 2.6,           // the starting pattern's noise frequency (lower: fewer, broader arms)
        offset: [0, 0, 0],    // moves the starting pattern (another set of arms)
        lo: -0.35, hi: 0.45,  // noise values at the arms' outer and inner edge
        floor: 0.25,          // share of the colour a grain keeps between the arms
        fall: 0,              // brightness falls as base + exp(-r / fall) (0: no falloff)
        base: 0.35,
        thick: 0,             // the disc's half-thickness (0: keep the emitter's)
        bulge: 0.18,          // the thickness swells toward the centre over this radius
        flat: 0.35,           // the thickness far out, as a share of the swell
        keep: 1,              // share of the emitter's own height kept when thick > 0
        gain: 1,              // multiplies the colour's light
        target: 0,            // 0: the arms thin the light (additive glow); 1: they thin the alpha (occluding dust)
      },
      wgsl: `let $ax = normalize(R.axis + vec3f(0.0, 0.0, 1e-9));
    let $B = basis($ax);
    let $q = p.pos - R.center;
    let $u = vec2f(dot($q, $B[0]), dot($q, $B[1]));
    var $hgt = dot($q, $ax);
    let $r = length($u);
    if (R.thick > 0.0) {
      let $hh = rand3(vec3u(p.seed, 7u, 13u));
      $hgt = $hgt * R.keep + (($hh.x + $hh.y) - 1.0) * R.thick * (R.flat + exp(-$r / max(R.bulge, 1e-4)));
    }
    let $th = atan2($u.y, $u.x) - R.wind / max($r, max(R.rmin, 1e-4));
    let $w = vec3f($r * cos($th), $r * sin($th), 0.0) * R.scale + R.offset;
    let $dens = mix(R.floor, 1.0, smoothstep(R.lo, R.hi, fbm3($w, 4)));
    var $fall = 1.0;
    if (R.fall > 0.0) { $fall = R.base + exp(-$r / R.fall); }
    p.pos = R.center + $B[0] * $u.x + $B[1] * $u.y + $ax * $hgt;
    if (R.target > 0.5) { p.color = vec4f(p.color.rgb * $fall * R.gain, p.color.a * $dens); }
    else { p.color = vec4f(p.color.rgb * $dens * $fall * R.gain, p.color.a); }`,
    },
  },
};
