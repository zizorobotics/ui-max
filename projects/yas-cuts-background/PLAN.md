# Hero 2: the YASCuts background

The YAS portfolio's showroom (`sites/yas-portfolio`) shows one product at a time. Hero 1
(`projects/yas-y-background`) is the glossy black lacquer Y. Hero 2 is the background of the YASCuts tab.

## The brief (the user, 2026-12-14)

- **The bar:** take only the long straight bar of the Y, the segment on its left, and lay it across the screen.
  It sits at about 18–20°, not 45°, so it covers more width.
- **The grow:** it starts at about 1 pixel and extends in thickness over a few seconds to its full width.
  The user called this "cinematic".
- **The camera:** it can zoom in for a parallax effect.
- **The light:** the same as Hero 1, with the same shading. Only the colours differ, like MetaLab's tabs: each tab
  its own colour, the same shadows. Here that is dark brown, with a dark brown background and colours that go with
  YASCuts' own (gold).
- **The questions, answered the same day:**
  - Layout: "either B or C, whichever looks cooler for Cuts. I think C would look cooler." C is used: from the
    top-left corner to the right edge, 65% down.
  - After the grow: "One loop that regrows."
  - The start: "Thickens in place".
  - The site: "Yes, brown + gold". YASCuts' panel and accents follow, and the violet wash is off on its film.

## How it is built (reusing Hero 1)

- **The bar** (`bar.js`): the Y's left arm outer bar (`outlineOf(SHAPE).loop[8 → 9]`), with Hero 1's section (a
  rounded square, bevel 0.2 of the thickness) and Hero 1's pose, drawn out 6 and 4 units past its ends. It is rebuilt
  on the CPU at each animation frame's thickness; the topology is the same at every thickness, so one BVH, refit on
  the GPU, serves the whole loop.
- **The camera** (`camera.js`, `measure/frame.mjs`): the eye stays where Hero 1's eye is at its frame 0. A reflection
  depends only on where the eye is, so the bar's faces show what the arm showed. The camera only turns (yaw −16.35°,
  pitch −3.40°) and rolls (30.09°) to lay the bar through the layout's two points.
  - A first try moved the eye 0.7 sideways to aim at the bar. Most of the bar went black.
- **The light** (`look.js`): Hero 1's seven lights, each at its own luminance (so the same shading), re-hued:
  - the broad boxes cognac brown `#8a4f26`, the strips pale gold `#ffe0a8`, the back rim gold `#e8b04a`;
  - the room `#56321c` at 6× Hero 1's luminance (a brown at the violet's luminance reads as black);
  - the base tint is warm.
  - Sheets `measure/looks1.png` and `looks2.png` compared leather, amber, cocoa, cognac, walnut and ember. Cognac was
    chosen.
- **One light moved:** the left strip is 2.5× further from its aim and 2.5× larger, so the same solid angle from the
  arm. A studio light is a one-sided panel. The long bar crossed that light's plane near the top-left corner, and its
  lit face stopped there in a hard edge the shape of the bar's section, a false end (`measure/topleft-zoom.png`).
  `measure/planes.mjs` checks every light against the bar over the loop: no crossing in frame now.
- **The timeline** (`timeline.js`):

  | time | what happens |
  | --- | --- |
  | 0–0.6 s | the hairline, 0.003 (one pixel) |
  | 0.6–4.6 s | thickens on a log scale to 0.3, Hero 1's bar: 2 px at 1.5 s, 10 px at 2.5 s, 70 px at 3.5 s, 135 px at 4.6 s |
  | 0.6–8 s | the camera pushes in 1.2× with a roll of −2.5° and a few degrees of turn, so the highlights glide |
  | 8–15.8 s | a drift |
  | 15.8–18.8 s | thins back to the hairline; the camera is home by 19.4 s |

  `test-timeline.mjs` checks the loop: the seam, smoothness, the ends off the frame, and the angle staying at 20–24°.
- **The render:** Hero 1's `render.mjs` with `--sketch projects/yas-cuts-background --set look=3,layout=0` at 1024 spp
  (16 × 64), paced (`--slow 25`). Hero 1's `encode.mjs` builds the site files, with `--still N` for the full-bar picture.

## Round 2: the push-out (2026-12-14)

**The verdict on round 1:** "It feels like someone is stretching it out, which I don't like ... it's supposed to start
from the right point, then extend onto its top left position ... an outwards extension and a facial extension at the
same time ... it should be like it's literally growing and penetrating."

**What changed:**
- The thickening in place (`THICK` / `thickAt`, kept in `timeline.js` for the record) is replaced by an extrusion.
  One rigid piece (`bar.js buildSpike`): a one-pixel point that widens over 3 units (an ease-out, no crease) into the
  full bar. It slides out of a slot off the right edge (x = −3) towards the top-left.
- Only the part past the slot exists. Nothing is ever scaled, only moved. Each place on the screen thickens because
  wider material arrives, which is the outward growth. The tip running right to top-left is the extension from its
  face.
- The light reads as light on a moving solid: the highlights stay where the studio puts them while the bar slides
  through them.

**Timing (`TIP`):**

| time | what happens |
| --- | --- |
| 0.4–4.8 s | in (ease-out, power 2.2): the point enters the frame at 0.8 s, reaches the top-left corner at 2.3 s, and the full bar fills the frame by 3.5 s |
| 4.8–15.4 s | at rest, 3.3 past the corner |
| 15.4–19 s | back into the slot, the same path easing in |
| 19–20.4 s | the empty room (poster = frame 0) |

**Checks:** `test-timeline.mjs` covers the seam, the monotonic in and out, one topology, the slot never in frame, only
the full bar from 3.6 to 16 s, and the 20–24° angle. `measure/push1.png` and `push-sheet.png` show the look.

## Files on the site

- `public/assets/yascuts-background.mp4`: the loop.
- `yascuts-background-poster.jpg`: frame 0, the hairline. It is the video's poster, so the film starts seamlessly.
- `yascuts-background-still.jpg`: the whole bar. It shows when the film does not play.
- `app/showroom.tsx`: the `#atmosphere-cuts` layer.
- `public/script.js`: only the film on show plays, and choosing YASCuts restarts its film.
- `public/style.css`: the layer's fade, the YASCuts tint `#b07a40`, the violet wash off, and a brown snapshot base.
