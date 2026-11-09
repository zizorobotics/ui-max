// rule/path-birth: grains born along a drawn path (an emit-phase rule). A Catmull-Rom centre line through up to 16 points
// [x, y, z, half-width], grains spread along it by length or by area, a round section from uniform to dense, veins by a
// noise in path coordinates, and a share thrown out as spray and haze, mostly to one side. See DESIGN.md.
export default {
  name: 'rule/path-birth',
  rules: {
    pathBirth: {
      phase: 'emit',
      vec4s: ['pts'],
      doc: 'grains born along a drawn path: pts is a list of [x, y, z, half-width] (n of them, up to 16) joined by a Catmull-Rom curve; each grain picks a place along it (byArea 1: in proportion to length × width, 0: to length), lies in the round section there (edge 0.5 uniform, larger denser at the core; depth flattens it toward up), keeps alpha by veins (an fBm in path coordinates: along, across) and a fade at the start; a share is thrown out as spray (specks, reach, to the side of +N by bias) or haze (fine, hazeReach); vel = tangent × speed',
      params: {
        // [x, y, z, half-width] per point; the default reserves all 16 (a vec4 list's default sets its capacity)
        pts: [-1, 0, 0, 0.2, 0, 0.2, 0, 0.2, 1, 0, 0, 0.1, ...new Array(52).fill(0)],
        n: 3,                    // how many points of pts are used (2..16)
        up: [0, 0, 1],           // the section's flat axis (the view axis for a path drawn on the picture plane)
        byArea: 1,               // 1: grains in proportion to length × half-width (even density), 0: to length (thin parts denser)
        edge: 0.5,               // section radius = u^edge: 0.5 uniform with a crisp edge, 1+ denser at the core
        depth: 0.6,              // the section's depth along up, as a share of its width
        along: 0, across: 2,     // veins: noise frequency along the path (per point) and across it (per half-width); along 0: none
        voff: [0, 0, 0],         // moves the vein pattern
        vlo: 0, vhi: 0.25,       // noise edges of the veins
        vfloor: 0.1,             // the alpha a grain keeps in a gap between veins
        fadeIn: 0, fadeFloor: 1, // the first fadeIn share of the path fades in from fadeFloor (a hazy start)
        spray: 0,                // share thrown out as specks
        reach: 0.3,              // the specks' distance beyond the band (exponential mean)
        sprayAlpha: 0.5,         // the specks' alpha (jittered down to half)
        haze: 0,                 // share thrown out as haze
        hazeReach: 0.1,
        hazeAlpha: 0.1,
        bias: 0.5,               // the thrown share leans toward +N (the left of the path's direction): 0 even, 1 mostly
        sprayDepth: 0.15,        // the thrown share's depth along up, as a share of its distance (keep it small under a perspective camera)
        tailMax: 4,              // the exponential tails stop at tailMax × their reach
        scatter: 0.7,            // the thrown share also spreads along the path by this share of how far it flew (0: each place throws along one normal line, and the normals of a bend focus into bright rays)
        speed: 0,                // velocity along the path's tangent (a flowing throw; 0 frozen)
      },
      wgsl: `let $n = clamp(u32(R.n), 2u, 16u);
    let $hA = vec3f(rand1(p.seed ^ 0x68bc21ebu), rand1(p.seed ^ 0x02e5be93u), rand1(p.seed ^ 0x967a889bu));
    let $hB = vec3f(rand1(p.seed ^ 0xb5297a4du), rand1(p.seed ^ 0x1b56c4e9u), rand1(p.seed ^ 0x3c6ef372u));
    let $hC = vec3f(0.0, rand1(p.seed ^ 0x7feb352du), rand1(p.seed ^ 0x846ca68bu));
    var $tot = 0.0;
    for (var $k = 0u; $k < 15u; $k++) {
      if ($k + 1u < $n) { let $p0 = R.pts[$k]; let $p1 = R.pts[$k + 1u]; $tot += length($p1.xyz - $p0.xyz) * mix(1.0, 0.5 * ($p0.w + $p1.w), R.byArea); }
    }
    let $target = $hA.x * $tot;
    var $acc = 0.0; var $i = 0u; var $t = 0.0; var $found = false;
    for (var $k = 0u; $k < 15u; $k++) {
      if ($k + 1u < $n && !$found) {
        let $p0 = R.pts[$k]; let $p1 = R.pts[$k + 1u];
        let $wg = length($p1.xyz - $p0.xyz) * mix(1.0, 0.5 * ($p0.w + $p1.w), R.byArea);
        if ($acc + $wg >= $target || $k + 2u >= $n) { $i = $k; $t = clamp(($target - $acc) / max($wg, 1e-9), 0.0, 1.0); $found = true; }
        $acc += $wg;
      }
    }
    let $i0 = select($i - 1u, 0u, $i == 0u); let $i3 = min($i + 2u, $n - 1u);
    let $a = R.pts[$i0]; let $b = R.pts[$i]; let $c = R.pts[$i + 1u]; let $d = R.pts[$i3];
    let $t2 = $t * $t; let $t3 = $t2 * $t;
    let $q = 0.5 * ((2.0 * $b) + (-$a + $c) * $t + (2.0 * $a - 5.0 * $b + 4.0 * $c - $d) * $t2 + (-$a + 3.0 * $b - 3.0 * $c + $d) * $t3);
    let $dq = 0.5 * ((-$a + $c) + 2.0 * (2.0 * $a - 5.0 * $b + 4.0 * $c - $d) * $t + 3.0 * (-$a + 3.0 * $b - 3.0 * $c + $d) * $t2);
    let $T = normalize($dq.xyz + vec3f(1e-6, 0.0, 0.0));
    let $N = normalize(cross(normalize(R.up + vec3f(0.0, 1e-7, 0.0)), $T) + vec3f(0.0, 1e-6, 0.0));
    let $B = cross($T, $N);
    let $s = f32($i) + $t;
    let $ang = 6.2831853 * $hA.z;
    var $off = vec2f(cos($ang), sin($ang)) * pow($hA.y, R.edge);
    var $rad = max($q.w, 0.0);
    var $dz = R.depth; var $thrown = 0.0;
    var $alpha = p.color.a * mix(R.fadeFloor, 1.0, smoothstep(0.0, max(R.fadeIn, 1e-6), $hA.x));
    if (R.along > 0.0) {
      let $u = vec3f($s * R.along, $off.x * R.across, $off.y * R.across);
      $alpha *= mix(R.vfloor, 1.0, smoothstep(R.vlo, R.vhi, fbm3($u + R.voff, 3)));
    }
    let $dir = normalize(vec2f(cos(6.2831853 * $hC.z), sin(6.2831853 * $hC.z)) + vec2f(R.bias, 0.0) + vec2f(1e-6, 0.0));
    let $tail = min(-log(max($hC.y, 1e-7)), R.tailMax);
    if ($hB.x < R.spray) { $off = $dir; $thrown = R.reach * $tail; $rad = $rad + $thrown; $dz = R.sprayDepth; $alpha = R.sprayAlpha * (0.5 + 0.5 * $hB.y); }
    else if ($hB.x < R.spray + R.haze) { $off = $dir; $thrown = R.hazeReach * $tail; $rad = $rad + $thrown; $dz = R.sprayDepth; $alpha = R.hazeAlpha; }
    p.color.a = $alpha;
    p.pos = $q.xyz + ($N * $off.x + $B * $off.y * $dz) * $rad + $T * (2.0 * $hB.z - 1.0) * R.scatter * $thrown;
    p.vel = $T * R.speed;`,
    },
  },
};
