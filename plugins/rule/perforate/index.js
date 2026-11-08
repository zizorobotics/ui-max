// rule/perforate: punches round holes through a dust mass. A field of cylinders along one axis (one per cell of a
// jittered lattice across it) pushes the grains inside each out to its rim after they move, so a sheet tears into a
// swiss-cheese of see-through holes with dense lips; radius 0 closes them. See DESIGN.md.
export default {
  name: 'rule/perforate',
  rules: {
    perforate: {
      phase: 'post',
      doc: 'punch round see-through holes into a dust mass or sheet (swiss cheese, lace, tunnels): grains inside a field of cylinders along axis (one per cell of a jittered lattice, radius × cell, drive radius to open and close them) are pushed out to the rim, where they pile into lips; kill 1 removes them instead',
      params: {
        axis: [0, 0, 1],      // the direction the holes run through the mass (toward the camera by default)
        cell: 0.3,            // lattice spacing across the axis, world units: one hole per cell
        radius: 0,            // hole radius as a share of the cell (0 closed … 0.5 holes touching)
        jitter: 0.7,          // how far a hole sits from its cell's centre (share of the cell)
        density: 1,           // share of cells that hold a hole
        vary: 0.3,            // per-hole radius variation (share of the radius)
        strength: 1,          // share of the way to the rim per frame (1 a hard edge)
        kill: 0,              // 1: remove the grains inside instead of pushing them
        depth: [-100, 100],   // only grains whose position along the axis (from offset) lies in this range
        offset: [0, 0, 0],    // moves the whole field
        seed: 0,
      },
      wgsl: `let $ax = normalize(R.axis + vec3f(0.0, 0.0, 1e-9));
    let $B = basis($ax);
    let $q = p.pos - R.offset;
    let $along = dot($q, $ax);
    if (R.radius > 0.0 && R.cell > 1e-5 && $along >= R.depth.x && $along <= R.depth.y) {
      let $u = vec2f(dot($q, $B[0]), dot($q, $B[1]));
      let $c0 = floor($u / R.cell);
      var $best = 1e9; var $bc = vec2f(0.0);
      for (var $k = 0; $k < 9; $k++) {
        let $cc = $c0 + vec2f(f32($k % 3) - 1.0, f32($k / 3) - 1.0);
        let $key = $cc + vec2f(R.seed * 17.13, R.seed * 5.71);
        let $hj = hash22($key);
        let $hp = hash12($key + vec2f(31.7, 11.3));
        let $hs = hash12($key + vec2f(7.9, 53.1));
        if ($hp < R.density) {
          let $ctr = ($cc + 0.5 + ($hj - 0.5) * R.jitter) * R.cell;
          let $r = R.radius * R.cell * max(1.0 + ($hs - 0.5) * 2.0 * R.vary, 0.0);
          let $d = length($u - $ctr) - $r;
          if ($d < $best) { $best = $d; $bc = $ctr; }
        }
      }
      if ($best < 0.0) {
        if (R.kill > 0.5) { p.life = 0.0; }
        else {
          let $v = $u - $bc;
          let $l = length($v);
          let $d2 = select(vec2f(1.0, 0.0), $v / max($l, 1e-6), $l > 1e-6);
          let $out = $B[0] * $d2.x + $B[1] * $d2.y;
          p.pos += $out * (-$best) * saturate(R.strength);
          let $vin = dot(p.vel, $out);
          if ($vin < 0.0) { p.vel -= $out * $vin; }
        }
      }
    }`,
    },
  },
};
