# dust-smoke-2: wave 2, lane dust & smoke (2026-11-09)

Bot `dust-smoke-2` (shift 2 of the lane; shift 1 was `dust-smoke-1`), three references in order. Scores: by eye (0–100)
and `tools/compare.py` over the reference's whole length. Minutes by the clock (`date` at the start and at the end of each
reference's box, plugin included). Result files: `research/build/results/arena-<id>.json`.

| reference | predicted | reached by eye | compare overall / region | rounds | minutes |
|---|---|---|---|---|---|
| arena-13419164 spark orb wrung into a whirlpool | close, 68 | **62** | 0.891 / 0.568 | 8 | 18 (17:26:52–17:44:49) |
| arena-5630819 sand thrown in a hook (still) | close, 68 | **48** | 0.702 / 0.000 | 8 | 16 (17:45:58–18:02:01) |
| arena-12646541 frilled coral ball | close, 62 | **55** | 0.737 / 0.173 | 8 | 8 (18:02:54–18:11:02) |

Every reference used its 8 rounds; the clock stayed under the 30-minute box each time (the plugins included). Mean by eye
55 against a predicted 66.

## arena-13419164: a ball of gold sparks that spins, wrings into a spiral and spills a tail
- **Piece** `sketches/particle-matter/13419164-spark-orb` (600×600, 100 frames at 20 fps; from `ring-ink`, little of it
  left).
- **Process**: 700k sparks born on a shell and placed on the frame-0 ellipsoid with a birth noise as brightness (the dark
  swirls). A morph holds them to an ellipsoid that blends through three sizes while its centre follows a path measured
  off the reference; the spin rule adds the path's own speed so the thick shell keeps up. The ball turns about the
  vertical, then about the view axis on a flat rotation curve (the inside faster: the swirls wind into a spiral, as the
  reference's measured flow says: clockwise, about 1.2 px a frame at every radius). `rule/let-go` lets grains go from the
  shell: a rising share of the brightest patches flies off along the spin as bigger, brighter sparks (the arms, later a
  tail under gravity), and a sheet of the left flank peels off up and round the ball (the crescent, orbiting by
  `attract`) and is gathered back by a second morph whose strength and damping are keyed.
- **Reused**: `ring-ink` (start), particles (shell emitter, morph ×2, attract, gravity, drag, flicker), soft shade,
  bloom, blur, display.
- **Made**: plugin `rule/let-go`; template `particle-matter/spark-orb`; note `library/notes/rules/morph.md`.
- **Source**: the ball's centre path and size off the bright core per frame, its brightness per frame (measured values).
- **Gaps**: smoke-choreography (the crescent smaller, no bright vertical seam in the late ball, a looser tail: 5),
  arm-threads (the reference's arms are thin chains of sparks: 3), surface-lanes (2).
- Biggest single gain: letting go only from the bright patches (round 4: a uniform blanket of sparks became arms;
  detail 0.64 → 1.0, scale 0.52 → 0.97, motion 0.57 → 0.97, overall 0.78 → 0.90). Kept round 7 (0.891) over round 4
  (0.898): round 4 had no crescent.

## arena-5630819: a burst of tan sand frozen in a hook (a still)
- **Piece** `sketches/particle-matter/5630819-sand-hook` (564×376, one frame; from `smoke-fibres`' lit-smoke setup).
- **Process**: `rule/path-birth` lays 450k grains at birth around a Catmull-Rom centre line through twelve points measured
  off the photograph (each with its half-width), in proportion to area so the band stays even, in a round section with a
  crisp edge, their alpha veined by a noise along the path; 5% are thrown out as specks and 8% as haze, leaning to the
  outside of the bend and spread along the path as they fly. Lit as occluding smoke under one lamp from above.
- **Reused**: the smoke-fibres lighting (premultiplied, sort depth, smoke shade, shadow with grain and thin), point
  emitter, blur, display.
- **Made**: plugin `rule/path-birth` (the researcher's gap tag `path-emitter`). No template: the piece is not yet a
  recreation (48); the plugin's example carries the setup.
- **Source**: the hook's centre line and half-widths off the photograph (`measure/band.py`, columns and rows).
- **Gaps**: photo-content (the photograph's band is a crisp sheet of packed sand with lit lumps, ours a softer speckled
  band; its spray finer and dimmer: 8), sheet-section (a ribbon section twisted along the path would carry the folded
  sheet: 6).
- Two rounds were lost to look, not shape: many faint spray grains add up to smoke (round 3), and spray kept flat to the
  picture focuses into bright cones wherever the path bends (rounds 6–8; a caustic, first blamed on the hash). The plugin
  spreads the thrown grains along the path (`scatter`). Compare's region stayed 0 on every round.

## arena-12646541: a crumpled ball of grains with frilled, coral-like leaves
- **Piece** `sketches/particle-matter/12646541-coral-ball` (600×600, 17 frames at 16.67 fps; from `smoke-fibres`' lit-smoke
  setup).
- **Process**: `rule/frilled-skin` places 1.6M grains each frame in closed form on a ball pushed out by a domain-warped
  ridged multifractal (the crests stand as thin curly leaves), with low lobes, a little fill inside each leaf and a small
  solid core that casts the self-shadow; the noise drifts (the ripple) and the ball turns. One lamp from the left and in
  front, absorb 6; a camera dolly for the reference's growth.
- **Reused**: the smoke-fibres lighting, point emitter, blur, display.
- **Made**: plugin `rule/frilled-skin` (the researcher's gap tag `particles-on-sdf`; the manual's own example name),
  template `particle-matter/frilled-ball`.
- **Gaps**: fold-pattern (crisper, more opaque leaves with deeper shadows and a ragged outline: 5), particles-on-sdf (a
  general WGSL distance for morph is still missing: 2).
- Biggest single gain: the domain warp (round 7: straight crests became curly leaves; 0.690 → 0.738, region 0.05 → 0.175).

## What the library gained
- Plugins (bot-made, dust-smoke-2; each passed `plugins.mjs check --gpu`, with its design note, test and captured
  example):
  - `rule/let-go`: grains let go of a held shape one by one by a rising share (side, cone, a per-grain gate), switching
    kind and keeping their speed, with a kick out and along the spin.
  - `rule/path-birth`: grains born along a drawn path (Catmull-Rom through up to 16 points with half-widths, by length or
    area, veins, spray and haze to one side, scattered along the path).
  - `rule/frilled-skin`: grains held in closed form to a frilled skin (a domain-warped ridged multifractal over a ball).
- Templates (bot-made, dust-smoke-2): `particle-matter/spark-orb` (0.891), `particle-matter/frilled-ball` (0.737).
  `recipes.mjs check`: 77 ok.
- Notes: `library/notes/rules/morph.md` (new: damping at strength 0, a thick band lags a moving centre, letting go one by
  one), `library/notes/systems/particles.md` (added: a vec4-list param's default sets its capacity; spray flat to the
  picture focuses into a caustic; specks versus smoke; a rule can switch a grain's kind).

## Lessons for the lane
- **Closed form at birth, again, for all three.** The spark ball is placed on its frame-0 ellipsoid, the sand is laid
  along its path with no throw simulated, the coral skin is placed every frame by formula. Shift 1 pre-aged a stream and
  wound a disc; the lane's lever is the same: say where the matter is as a function, and let rules move only what moves.
- **Measure before the first capture.** Block-matching flow gave the spin's sense and rotation curve, the bright core's
  centroid per frame gave the ball's path, column and row profiles gave the sand's centre line (twice as thick as I had
  eyeballed), per-frame luma gave the brightness keys. Each one replaced rounds of guessing (scripts in each piece's
  `measure/`).
- **Choreography by kinds.** A mass that sheds parts is two kinds: the held one (spin and morph `only` on it) and the
  free one (gravity, drag, a gathering morph `only` on it), with `rule/let-go` moving grains across. A share gated to the
  bright patches of a birth noise turns a spinning ball into sprinkler nozzles that draw arms.
- **Grains that must read as grains**: few opaque specks under one a pixel. Many faint grains add up to smoke (the sand's
  round 3), a fine net of crests reads as a web (the coral's round 1).
- **Light**: take the lamp from the reference, not the researcher's guess (the coral's came from the left and in front,
  not from above), and give a lit mass a solid core, or the lamp passes through the shell and the ball glows evenly.
- **What carried the batch**: the lit-smoke setup of `smoke-fibres` (premultiplied, sorted, smoke shade, shadow),
  additive soft sprites for glow, `morph` with keyed blends and centres, and inline rules turned into plugins. What did
  not: `vortex` (shift 1's note), streak mode for a still.
- **What misled** (and where a note was left): `morph`'s damping at strength 0 and its lag with a thick band (note
  `rules/morph.md`); a vec4 param's capacity (particles note); the spray caustic (particles note and path-birth's design
  note); the researcher's lamp direction for the coral and its recipe for the sand (a moving sphere emitter frozen at a
  frame: closed form needs neither); compare's region map on a still with a thin diagonal subject (0 on every round).

## Manual lines that were unclear or wrong
- `rules/morph`: "damping of the speed away from the band" does not say that it applies at any strength, so a morph
  keyed to gather later still holds released grains from frame 0.
- Plugins section: a vec4-list param (`vec4s`) holds no more entries than its default; a plugin must reserve its
  capacity in the default.
- Nothing says a rule may write `p.kind` (it is stored back); `rule/let-go` relies on it. A line under Particles would
  make kind switching a known tool.
- The lane file I read had `wave2` but no "Shift 1" note, and the items' `start_from` still led with the older
  templates; the "By vibe" row in the manual did carry shift 1's lessons.

## Rules and the machine
- No command was refused this shift.
- Two slips against the brief's shell rules, both harmless:
  - One `node -e` one-liner held WGSL with `$` locals inside bash double quotes. Bash expanded them as shell variables,
    so one capture failed to compile (spark orb, round 5). That piece was fixed with the Edit tool, and later edits were
    script files.
  - One later `node -e` edit of the path-birth plugin carried backslash escapes (`$`, `\n`) to avoid that. It ran
    correctly, but the brief asks to avoid such escapes.
- GPU: `capture.mjs`, `compare.py` and `plugins.mjs check --gpu` only, one at a time. The GPU lock queued several
  captures behind other bots. No `BudgetError`, no stopped capture; the heaviest frame (1.6M lit grains) took 3 ms of GPU
  time. A hook suggested starting a preview server; the brief forbids it, so it was not started.
- Wrote only:
  - my three pieces (each with its `measure/` scripts and round snapshots);
  - two templates (`spark-orb`, `frilled-ball`) and three plugins (`let-go`, `path-birth`, `frilled-skin`);
  - three result files, this report, and `library/notes/`.
- git untouched; nothing committed.
