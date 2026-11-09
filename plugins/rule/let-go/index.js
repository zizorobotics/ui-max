// rule/let-go: grains let go of a held shape. A rising share of the kind this rule runs on (give it `only`) switches to
// kind `to` the frame its random tag falls under the share, keeping its speed and taking a kick out and along the spin;
// from then on the new kind's own rules move it (gravity, drag, a second morph that gathers it back). See DESIGN.md.
export default {
  name: 'rule/let-go',
  rules: {
    letGo: {
      phase: 'update',
      doc: 'grains let go of a held shape: run it with only = the held kind; each grain switches to kind index `to` the frame its random tag (misc.w) falls under share × the side weight (smoothstep of cone over its direction from center against side), if its misc.z is at least gate; it keeps its speed, takes kick outward and tkick along the turn about axis (negative: the other way), its size × grow and (bright > 0) misc.z = bright. Drive share upward over the loop: it is a running total, never undone',
      params: {
        center: [0, 0, 0],    // the held shape's centre (drive it with the morph's centre)
        share: 0,             // the share of the held kind let go so far (0..1); drive it upward
        side: [1, 0, 0],      // the side that lets go first
        cone: [-2, -1],       // smoothstep edges on dot(direction from center, side): [-2, -1] lets go on every side
        gate: 0,              // only grains whose misc.z is at least this (a per-grain value an emit rule set: patches)
        to: 1,                // the kind index they become (the position in the system's kinds list)
        axis: [0, 0, 1],      // the turn the tangential kick follows (right-handed; the view axis for a swirl seen face on)
        kick: 0,              // speed added straight out from center
        tkick: 0,             // speed added along the turn about axis (negative: against it)
        grow: 1,              // size multiplier at the moment they let go (bigger sparks)
        bright: 0,            // > 0: misc.z set to it when they let go (a piece's light rule can read it); 0 keeps misc.z
      },
      wgsl: `let $to = u32(max(R.to, 0.0) + 0.5);
    if (p.kind != $to) {
      let $d = normalize(p.pos - R.center + vec3f(1e-6, 0.0, 0.0));
      let $side = normalize(R.side + vec3f(1e-6, 0.0, 0.0));
      let $w = smoothstep(R.cone.x, R.cone.y, dot($d, $side));
      if (p.misc.z >= R.gate && p.misc.w < R.share * $w) {
        p.kind = $to;
        let $t = cross(normalize(R.axis + vec3f(0.0, 1e-7, 0.0)), $d);
        let $tl = length($t);
        if ($tl > 1e-5) { p.vel += $t / $tl * R.tkick; }
        p.vel += $d * R.kick;
        p.misc.y *= R.grow;
        if (R.bright > 0.0) { p.misc.z = R.bright; }
      }
    }`,
    },
  },
};
