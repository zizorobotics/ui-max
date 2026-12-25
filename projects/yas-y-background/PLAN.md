# YAS Y background: the full plan (phase 3)

The goal: the main background of the YAS portfolio, built in UI Max from scratch. It is a glossy black lacquer **Y** made the way the reference star is made (MetaLab's background video, `sites/yas-portfolio/public/assets/metal-background.mp4`), with the same light, material and motion, rendered to a video.
- Every frame comes from code, never from an AI generator.
- The Y is designed from the original reference only.

- **Home:** `projects/yas-y-background/` (this worktree).
- **Section:** other.
- **Vibes** (picked by AI): chrome & bevel, type as matter.
- **Delivery:** a rendered video.

**The rule for this build** (the user, 2026-12-13): reuse what UI Max already does well. Anything in the library that only looks close is rebuilt from first principles, not bent to fit.

## 1. What the reference is (phase 1 findings)

**Shape**
- The star is a **hollow frame**: one long square-section bar following the star's outline, with mitred corners and a small rounded bevel on every edge.
- It is **cut into two layers** at the left and right points. The upper half and the lower half sit slightly offset from each other.
- The camera is so close that the points run off the frame, and the middle stays empty and dark.

**Material**
- Black lacquer. Nearly all of it is black.
- The colour comes only from reflections of large soft violet and indigo light panels.
- A few faces turned toward a panel go pale lavender.
- Thin, sharp white lines run along the bevels.

**Light**
- There is no direct light, only a dark studio with violet softboxes and thin white strip lights, mostly from the right.
- The background is black with a faint violet tint in one corner.

**Motion** (20 s, seamless loop)

| time | what happens |
| --- | --- |
| 0–1.3 s | hard, rigid bars |
| 1.3–2.3 s | the hard surface becomes a thin skin and crumples: many small wrinkles across each bar, deepest at the bends, hundreds of tiny highlights in the creases; the outline stays put |
| 2.3–16 s | the skin pulls taut: soft, rounded, slightly thicker tubes, corners turned into soft bends, a gentle wobble, while the object turns and the camera drifts closer |
| 16–18.8 s | it firms back into hard bevelled bars |
| 18.8–20 s | hard, matching frame 0, so it loops |

**What the motion really is:** the wrinkles are physical buckling, and the rounding and thickening is pressure. A square tube of skin that loses its hard core and is then filled with pressure does exactly this:
- the flat faces bulge;
- the corners round;
- the cross-section grows to the circle with the same perimeter, which is why the soft tubes are a little thicker;
- while it is slack, any extra length buckles into crosswise wrinkles.

So the honest way to make it is to simulate that skin, not to paint wrinkles on with a formula. UI Max's own rule says the same: a process that produces the picture, never a formula that paints it.

## 2. Reuse, and what is rebuilt from first principles

**Reused as it is** (the foundation, proven):
- the piece runner: `definePiece` and frame replay from the last reset;
- the frame graph with compute passes;
- `Buffer` and `Texture`;
- the camera;
- the finishing kit: `ssao` for crease shadows, `fxaa`, `bloom` (barely), grain, `display` with AgX tone mapping;
- `tools/capture.mjs` and the GPU lock;
- ffmpeg.

**Rebuilt from first principles** (the library pieces that only look close):

| close, not right | why it does not fit | built from first principles instead |
| --- | --- | --- |
| `systems/text3d` (extruded font letters) | solid letters from a font: no hollow bar frame, no layers, no skin that can move | **The Y skin mesh:** the Y's outline as a path, a rounded-square profile swept along it with true mitred corners and a real bevel, cut into two layers with capped ends. Fine enough along the bar to carry the wrinkles (about 6 points per wrinkle). |
| `plugins/system/raymarch` and the `sdfPass` scene route | a distance field cannot carry a simulated skin, and the plugin turns reflections off | **A mesh renderer for the skin:** vertices read straight from the simulation's buffers, normals recomputed every frame from the moved surface, drawn at twice the size and scaled down for clean edges. |
| procedural "wrinkle" displacement (my first plan) | a formula painting wrinkles: they come out regular, and they do not move like the reference | **A skin simulation on the GPU** (position-based dynamics, the method used in film and game cloth): stretch and shear springs, bending stiffness (which sets the wrinkle spacing, the way thickness does for real material), pressure along the normals, and a "core" that holds the skin to the hard shape and is let go and taken back on the timeline. The buckling and the taut rounding come out of the physics. |
| the `env` studio preset (a generic studio) | approximate panels in fixed places; the reference's reflections are its own specific softboxes | **The studio as a light map:** an HDR environment image computed from the reference: each violet softbox and white strip placed, sized and coloured where the reference's reflections show it, with real soft falloff. It is loaded through `envImage` and blurred by roughness in the foundation's own way. |
| the default material | one-layer plastic | **Lacquer:** a black base under a clear coat (the Fresnel of a refractive index of 1.5, a nearly mirror-smooth coat), so the edges brighten at grazing angles and the faces stay black until they meet a panel. |

## 3. The model: one system for every frame

- **Deterministic.** The simulation has fixed sub-steps, no atomics and a fixed order, so the same frame always comes out the same.
- **Seekable by replay.** Asking for frame N replays the simulation from frame 0. That is fast, so any window of frames renders exactly.
- **The timeline** drives a handful of numbers, all measured from the reference:
  - how strongly the core holds;
  - the pressure;
  - the slack (extra skin length);
  - the bending stiffness;
  - the object's turn;
  - the camera path;
  - the light map's turn.
- **The loop.** At the end the core takes the skin back to the exact hard shape, so frame 599 runs into frame 0 with no seam.

## 4. The steps

1. **Measure the reference.**
   - Frame-by-frame sheets.
   - Shape: bar thickness against the whole shape, how big the bevel is, the cut and offset of the layers, how close the camera is.
   - Colour: the black level, the violet hue, the brightest lavender, the white edge lines, the corner tint.
   - Panel positions, read from where the reflections fall.
   - Timing: when the crumple starts and ends, when it firms up, the turn and the camera drift, per second.
2. **Build the Y skin mesh** (path, profile, mitres, bevel, layers, caps). Check it hard and still.
3. **Build the studio light map and the lacquer renderer.** Render the hard Y at frame 0.
4. **Colour check (shown to you).**
   - Our frame 0 beside the reference's, full size, tuned until the colour matches by eye and in numbers (`python tools/compare.py --ref`: histogram, mean violet, black level).
   - You confirm the colour, or say what to change.
5. **Build the skin simulation.**
   - Tune the slack and stiffness until the wrinkles match the reference's spacing and depth at 1.5–2.3 s.
   - Tune the pressure until the soft tubes match at 3–16 s.
   - Check side-by-side sheets at 0, 1.5, 1.8, 2.4, 3, 9, 17 and 18.8 s.
6. **Timeline and camera:** match the reference's turn and drift, and close the loop.
7. **Render:**
   - 600 frames (20 s at 30 fps), in captures of 120 frames, one at a time through the GPU lock;
   - joined with ffmpeg into an H.264 MP4 at 1920 x 1152, about 3 MB, plus a poster JPG;
   - check the loop seam.
8. **Show you the video.** On your yes:
   - swap it into the site;
   - update `ASSETS.md`, removing the MetaLab credit;
   - log it in BUILD-LOG;
   - push only when you say so.
9. **Library:** if the skin simulation or the light-map builder will serve the four product backgrounds, it becomes a plugin through the gate (section other, project yas-y-background), with an honest library-search section.

## Progress

**2026-12-13: steps 1–4 built; the colour check is waiting for the user.**
- `geometry.js`: the Y skin, 110k vertices, two layers. Its checks are in `test-geometry.mjs`.
- `studio.js`: the light map. Panels are aimed with `measure/reflections.mjs`.
- `sketch.js`: the normal pass, the lacquer, the box downsample, and ACES tone mapping (AgX lifted the blacks).
- `timeline.js`: frame 0 so far.
- Frame 0 takes 0.26 ms of GPU time.

Colour against the reference at frame 0 (`measure/colours.py`):

| band | ours | reference |
| --- | --- | --- |
| dark reflections | #040334, hue 242 | #04053b, hue 241 |
| mids | #4137bc, hue 244 | #211ab5, hue 243 |
| brights | #a994e6, hue 263 | #a58af6, hue 257 |
| backdrop | #04001a | #07001b |

The brights cover 2.8 % of the frame against 6.5 %: the Y has less lit area than the star. The images are `measure/colour-check-side.png` and `measure/colour-check-ours.png`.

**2026-12-13, round 2 (the user: "same orientation, thicker, the star's gorgeous bevels").**

- **Calibrated on a replica of the star.** The star is rebuilt in `geometry.js`: `STAR`, `starLayers`, two bent bars with square-cut ends.
  - Its pose was solved from 8 bend corners read off the reference (`measure/fitbends.mjs`).
  - Every lens tried gives the same turn: yaw 40°, pitch −35°, roll 20°.
  - Render the replica with `--param shape=1`, and add `--param debug=1` for the face-direction overlay (`measure/overlay.py`).
- **The Y in the star's exact pose is a tangle**, so it takes the same kind of turn, gentler (28°, −22°, 12°), from further back.
- **Thicker bars:** 0.24, up from 0.26 on a smaller Y.
- **Bigger bevels:** 18 % of the bar, the star's size measured off zoomed crops, up from 8 %.
- **Fixes:**
  - the cut-face rings no longer turn inside out (0 folded triangles);
  - the lights were re-aimed for the pose (`measure/reflections.mjs y 0`);
  - the lavender's light colour was worked back through the tone curve, to (0.14, 0.088, 1).
- **The bands now:**

  | band | ours | reference |
  | --- | --- | --- |
  | darks | #04033e | #04053b |
  | mids | #2d23bb | #211ab5 |
  | brights | #a896e6, hue 264 | #a58af6, hue 257 |

- **The images:** `measure/colour-check-2-*.png`.

**2026-12-13, round 3 (the user: "the lighting needs to glide, more contrast, the bevels look professional on the star").**

- **The studio is rebuilt as a product shoot.** A few large, evenly lit, hard-edged softboxes in a black room, and no fills:
  - a flat lavender box that only the arms' inner faces see;
  - a gradient blue box, so the side faces get long ramps along the bars;
  - thin hard strips that only the bevels catch;
  - a dim gradient sheen, so the black fronts keep their form;
  - a blue rim light, and a broad soft "edge roll" box that only the rounded edges sweep through.
- **Panels have ramps on both axes** (`ramp`, `rampUp`).
- **The Y is chunkier:** bar 0.3, rounded edge 0.06 (20 %), stroke 0.56, camera at 2.3.
- **The bands now:**

  | band | ours | reference |
  | --- | --- | --- |
  | darks | #04023a | #04053b |
  | mids | #281ec9 | #211ab5 |
  | brights | #7563e5 | #a58af6 |

  Our brights are bluer: the lit faces are blue here, where the star's are lavender.
- **The images:** `measure/colour-check-3-*.png`.

**2026-12-13, round 4 (the user: "the gloss is 70 % there, the light needs detail, the top looks like MS Paint").**

- **A GGX-prefiltered light map, from first principles** (`studio.js bakeGlossy`):
  - 7 roughness levels;
  - each texel integrates the room over the GGX lobe with 384 Hammersley samples;
  - filtered importance sampling (Křivánek), reading the right mip per sample.
  - This replaces the box-blurred mips, which made flat faces read as flat fills.
- **The lacquer is two layers, like car paint** (`sketch.js` `LACQUER_FS`):
  - a clear coat: GGX roughness 0.04, split-sum Fresnel, for the crisp lines;
  - over a glossy black base: roughness 0.22, F0 0.012, for the soft glow that glides;
  - plus a whisper of diffuse.
- **The Y is redesigned at the top:**
  - level arm tops kept, since they read at once (square-cut arm ends were tried: they read as a fork);
  - the V between the arms opened into a 0.24 flat, so there is no spike. The flat must be wider than about 0.16, or its inner side folds.
- **Framing:** the whole top is in frame, and the stem runs off the bottom.
  - Pose: turn [22, −16, 8], eye 2.6, shift y −0.35.
- **The images:** `measure/colour-check-4-*.png`.

**2026-12-13, round 5 (the user: "still needs more work", and wanted the full image).**

- **Tipped back like the star** (turn [24, −32, 10]), so three broad side faces open to the camera:
  - the undersides of the arm tops and the V;
  - the right stem's inner face, which is the anchor slab.
- **The studio is re-aimed from the reflection map** for this pose:
  - a tight lavender box on the slab;
  - a blue gradient under the undersides;
  - small blue boxes for the left-facing faces and the right arm's inner faces;
  - a sheen on the fronts;
  - a soft edge-roll box;
  - a horizon strip and a left strip, for the crisp edge lines.
- **Specular anti-aliasing (Kaplanyan 2016)** in the coat: the dotted hairlines are gone.
- **The images:** `measure/colour-check-5-*.png`.

**2026-12-13, round 6: the renderer replaced by a path tracer.** The user said the lighting was faked ("techniques on the surface") and asked for first principles.

**The root cause:** an environment map puts every light at infinity, so a flat face reflects one direction. Aiming softboxes per face was compensation for that.

**Now:**
- `bvh.js`: a SAH-binned BVH over the skin, 146k nodes, built in 343 ms. Its checks are in `test-bvh.mjs` and agree with brute force.
- `tracer.js`: a compute-shader path tracer.
  - The BVH traversal is one flat loop (this machine's compiler and nested loops).
  - The two-layer lacquer is a real BSDF, with GGX coat and base lobes, importance-sampled.
  - Next-event estimation samples the rectangle lights, with shadow rays and power-heuristic MIS.
  - Russian roulette, and a firefly ceiling per sample.
  - The camera never sees the lights; they stand outside the shot.
- `lights.js`: the studio as physical rectangles at real positions around the Y:
  - an overhead softbox and an under softbox;
  - a left strip, a right gradient, a back rim strip;
  - a dim front fill.
- `sketch.js`, params `pt`, `spp`, `sub`, `depth`: the samples accumulate over `sub` engine frames per animation frame.
- **Cost:** 1.3 ms per sample at 1080p. 256 spp is about 0.3 s per animation frame, in batches of 8 per engine frame.
- **Frame 0:** `measure/pt-ours.png`, and `measure/pt-stacked.png` with the star above it.

**2026-12-13, round 7: the lights tuned (`lights.js`), placed by where the faces look.**

- **Under lavender.** A big, even box under the Y, so the arm-top and V undersides become the star's lavender slab (a bar's underside seen from below).
- **Left gradient.** A tall ramp box, so the left-facing faces glide from black to blue.
- **Overhead sheen.** Dimmed to a gradient, so the fronts stay near black.
- **The strips:** a left strip, a right gradient and a back rim strip, for the edge lines.
- **256 spp:**

  | band | ours | star |
  | --- | --- | --- |
  | brights | #9f8ae7, hue 260 | #a58af6, hue 257 |
  | mids | #382db4 | #211ab5 |
  | darks | #0b073c | #04053b |
  | backdrop | #04001a | #07001b |

  The lit area is 8 % against 14.6 %: the Y's bars cover less of the frame than the star's.
- **The images:** `measure/pt-ours.png`, `measure/pt-stacked.png`.

**2026-12-13, round 8: the crumple (phase 3 part B).** The user: "Yes, start the crumple".

**The reference's motion, measured.** Exact frames at 0.1 s steps: `measure/crumple_frames.py`, `measure/crumple-sheet.png`, `firm-sheet.png`, `wrinkle-zoom.png`, `all-sheet.png`.

| time | what happens |
| --- | --- |
| 1.2 s | wrinkles at the right point only |
| 1.4 s | the right half wrinkled |
| 1.5 s | wrinkled everywhere |
| 1.6–1.8 s | coarsening, deepening crosswise folds about 0.4 of the bar apart; the bars keep their volume, like a sleeve bunched on an arm |
| 1.9–2.3 s | they inflate |
| 2.3–16.5 s | soft, rounded tubes with soft bends |
| 17.0 s | still soft |
| 17.5 s | nearly hard |
| 18.0 s | hard |

The camera (`measure/camera.py`, a brute-force similarity fit to frame 0's edges):
- still to 2.5 s;
- pushes in to about 1.2× and rolls about −4.5° by 7–8 s;
- wanders to 16 s;
- back out (about 1.1× at 18 s, already hard), home by 19.5 s.

**`sim.js`: the skin, simulated on the GPU with XPBD** (small steps: 16 substeps a frame, one Gauss–Seidel pass each). Every constraint colour is race-free, so every frame is the same bits on replay.
- **Stretch:** round and along the bar; the slack (extra skin) lengthens the rest length on the bar only, never on the cut faces.
- **Shear:** both diagonals of each quad.
- **Bending:** weighted second differences along both grid lines.
  - Shape memory is anisotropic: 0.85 along the bar, so the outline's corners stay corners, and 0.35–0.6 round it, so the section goes soft.
  - The cut faces keep the curvature they were built with.
- **Poles:** each pole is one thread walking its ring.
- **The core:**
  - a spring to the rest shape, stiff (a projection) where it holds, released as a front from the upper right across the Y (1.2–1.42 s, 0.2 s rise);
  - a solid contact, so the skin only folds outward, into round sleeve folds;
  - taken back on a late cubic ramp, so the last frames are the rest shape exactly.
- **Pressure** along each vertex's area normal; masses by area, with a floor of a quarter of the mean.
- **A ring skeleton** holds each ring's centre, so the outline stays put.
- **The flaws** that seed the buckling are a smooth field (value noise, about 0.2 apart). White noise per edge seeded grid-scale crinkles.
- **The wrinkle spacing** follows λ = 2π √h (k_bend / k_core)^¼. Round 1 gave half the reference's spacing, so the ratio was raised 16×.
- **The tracer's BVH** is refit on the GPU each frame, one level per dispatch.

**Cost:** 1.5 ms of GPU per simulated frame.

**`timeline.js`:**
- `SKIN` and `skinAt(sec)`: the material, the crumple, the soft state, the keys (inflate 1.8–2.25 s, deflate 16.3–17.4 s, firm 16.6–18.0 s).
- `MOTION` and `stateAt(sec)`: Hermite keys for the dolly, roll and yaw/pitch sway. Pushing in, the camera's aim rises so the Y's top stays in frame.

**`sketch.js`:**
- params `sim` and `start`: frames before `start` are simulated without tracing;
- the downsample handles a fractional ss;
- `reset` puts the skin back.

**`render.mjs`:** a paced path-traced render of any stretch of the loop, joined with ffmpeg.

**`test-sim.mjs`** (GPU; all ok):
- frames 30 and 545 are the rest shape exactly, so the loop has no seam;
- no NaN;
- no edge more than 0.0087 off its length;
- frame 54 replays to the same bits.

**Tuning rounds** (`measure/sim1…7-sheet.png`, `pt-sim1/2-sheet.png`):

| problem | fix |
| --- | --- |
| tubes ballooned into loops at the 56° arm tops | more core in the soft phase, and memory |
| wrinkles too fine | the stiffness ratio ×16 |
| chaotic, volume-losing crumple | solid core contact |
| firmed too early | cubic core ramp |
| cut faces knotted | no slack and full memory on them, the mass floor |

**The PC:** path-traced captures run 22 ms of GPU per engine frame back to back, so they now run with the runner's `slow=30` gap (about half load).

**2026-12-13, round 9: into the hero, centred, clean.** The user, after the 64-spp preview went into the site's hero: "center it in the middle, check anything else wrong, remove the little noisy specs in the final render".

**Framing** (`measure/framing.mjs`, the rest skin projected through the pose and the camera, with the site's own 1.09 zoom as an option):
- the Y's visible middle sat at −0.18 of the half-width;
- the camera now pans left by 0.37, the Y staying where it is among the lights, so its middle is within ±0.04 of the screen's all loop;
- the aim rises 2.7× the plain-dolly amount while pushing in, so the arm tops stay inside the frame all loop (highest 0.96, with the site's zoom).

**Noise:**
- The film grain pass is gone, and the lens's colour fringe halved (the thin rim lines carried a red pixel edge).
- `tracer.js` samples the first bounce with the R8 low-discrepancy sequence (Roberts' generalised golden ratio), Cranley–Patterson shifted per pixel and frame: the pixel jitter, the light, the point on it, the lobe, and the direction.
- Measured against a 512-spp frame (`measure/noise.py`), with the RMS of the lit part of the left-arm crop:

  | version | RMS |
  | --- | --- |
  | R8, 64 spp | 14.6 levels |
  | R8 with light splitting (every light at the first bounce), 64 spp | 17.9 levels, at twice the cost, so not used |
  | 512 spp | about 2 levels |

**The final:** 1024 spp (16 × 64), paced (`slow` 25 ms). It took 31.4 min at about 45 % GPU. Against the 512-spp frame, the lit crop is at 2.6 levels RMS, much of which is the reference's own noise. Encoded to 3.27 MB with a 113 kB poster, and swapped into the hero. Checked in the site at the pane's size and at 375 × 812 (the phone crop shows the Y's V), with no console or server errors.

**Faults checked:**
- the thin bright lines under the arm tops are the lacquer's grazing rim (Fresnel), physical, not a seam;
- 1.8 s and 2.1 s read as intended;
- the loop seam is covered by the tests.

**Site:**
- `encode.mjs` makes the web H.264 (two-pass, 1.3 Mb/s, about 3.2 MB) and the poster into `sites/yas-portfolio/public/assets`;
- `app/showroom.tsx` points the hero at `yas-y-background.mp4` and its poster;
- `ASSETS.md` credits the render and marks the MetaLab files unused (kept until approval).

## 5. Limits and risks

- **The simulation is the hard part.** Buckling can be unstable, and folds can pass through each other. The protections are small sub-steps, a skin-thickness limit, and as a last resort a simple self-collision test against the bar's centre line.
- **Self-reflection.** A mesh renderer reflects the light map, not the Y's other arms. The reference shows almost no arm-in-arm reflection, so this is acceptable. If it is missed, a screen-space reflection pass can be added.
- **The motion follows MetaLab's animation closely.** You have chosen that. It is worth a check with them or a lawyer before it goes live.
- **The PC:** the simulation and the render are a few milliseconds per frame on the 5090, far below the 80 % limit, with captures one at a time through the lock.
- **No commits or pushes** without your word. Only this folder is new.
