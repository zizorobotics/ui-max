# UI Max

UI Max is a WebGPU engine for visuals made by code, plus a library of everything it can make. Claude bots use it to
recreate the owner's hand-picked references precisely, and to design new things from the same parts: website hero
objects, a 90s-style game, interface pieces. Every build adds to the library, so it grows with use.

This pack has five files:
1. **This one:** the engine, what it is good at, its plugins.
2. **Collections, vibes and taste:** what references it learned from, how far it got, what the owner likes.
3. **The library at a glance:** each part of the library, strong and weak.
4. **The atoms:** the engine's vocabulary in full.
5. **What is missing:** what to look for, in order.

## The engine in one paragraph
The engine is written in WGSL on WebGPU and runs in Chrome on an RTX 5090. A piece is usually a short JSON document.
It lists systems (particles, drawn strokes, flat shapes, type, extruded 3D letters, pixel art, images, custom shaders,
simulated fields) and finishing passes (paper, grain, bloom, dither, print, glitch). Cameras, keyframes and live
inputs such as pointer and scroll drive it. When data cannot say something, a piece is code instead. A comparer scores
each render against its reference. Across the 76 references built so far, bots reach 75 out of 100 by eye on average.

## What it is good at
- **Shaders.** The custom shader system is the most used part of the library, with 106 uses. Any look a process in
  WGSL can express is in reach, plus 37 finishing passes.
- **Realism in texture and light.** In the owner's words, it is "really good at generating noise, realistic noise and
  dust and specks". It does lit smoke with self-shadowing, film and scan grain, paper fibre, ink bleed and dye physics.
  Outside the library, it also has physically based light from a path tracer.
- **3D and depth.** Raymarched scenes with soft shadows, extruded and bevelled type with reflections, striped tubes and
  knots, particle volumes in 3D, ambient occlusion.
- **Cameras.** Orbits, dollies, presets, keyframed paths, push-ins and zooms, and a flat 2D stage in pixels.
- **Process looks.** Print, toner, riso, dither, halftone, photocopy, VHS.
- **Exactness.** Pixel art and 1-bit graphics come out right to the pixel. Diagrams and plates come out near facsimile.
- **Type as matter.** Kinetic, dotted, dashed and smoky letters.

## What it is not good at yet
Clean glossy looks, glass, light themes, page layouts, UI components, soft 3D materials, hair, water, illustration, and
depth of field. File 5 covers them.

## The plugins
19 plugins, all made by build bots and all reviewed:
- **Systems (5):**
  - **mark-grid:** a grid of one mark whose tone comes from data or a layer.
  - **raymarch:** 3D distance-field scenes.
  - **ribbon:** bands of type or stripes along drawn paths.
  - **stamp:** a shape stamped along a spine.
  - **tube:** striped tubes along 3D knots.
- **Effects (7):**
  - **dye-grain:** uneven ink take-up.
  - **pixel-upscale:** pixel art shrunk the way websites shrink it.
  - **ramp-dither:** hand-shaded pixel ramps.
  - **scan-grain:** scanner grain.
  - **scan-sweep:** an original slid on a copier.
  - **shear:** type skewed as data.
  - **weave-screen:** colour seen through a woven screen.
- **Particle rules (6),** all for dust and smoke: frilled-skin, let-go, path-birth, perforate, sway, wound-arms.
- **Generator (1):** hull, the outline of a group of circles.

## Built, but not in the library yet
The most advanced 3D work is uncommitted project code, in the worktree `.claude/worktrees/gifted-faraday-0506d3/`:
- **A path tracer** written from first principles: physical softbox lights, a fast ray structure, clear-coat lacquer,
  and a skin simulation that crumples and pulls taut. It renders the YAS portfolio's hero films.
- **The gloss layer:** a clear coat over a coloured body, with clean white highlights and coloured shadows. A tone
  curve keeps saturated colours saturated.
- **The YASCuts barber pole:** modelled, path traced, and turned live on a web page from baked light at 60 frames a
  second.

## Sections
- **A:** the art collection. 389 references in 13 vibes, being built.
- **B:** the UI reference set. 508 interfaces in 23 vibes, tagged, not built.
- **other:** anything else, such as a website or a game, in its own project folder.
