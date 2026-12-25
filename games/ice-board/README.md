# Ice Board

A 90s-style 3D game built on UI Max. Its look comes from the piece `sketches/chrome-logo/32412096-ice-board`
(arena-32412096): ice on a board of granite and marble tiles in space, dithered to five colour ramps at 320 x 240.
The goal of the finished game: two players on opposite corners knock each other off the board.

This is **phase 1**: the chase camera, the character's movement, the 90s feel, the physics and its admin HUD, hit
feedback and sound. The duel is phase 2.

## Run it

```bash
node tools/serve.mjs
```

Then open `http://127.0.0.1:8417/games/ice-board/` in Chrome or Edge (it needs WebGPU).

| key | does |
|---|---|
| `W A S D` or arrows | run, relative to the camera |
| `Space` | jump |
| `Q` `E` | swing the camera 45 degrees |
| `B` | drop a block |
| `R` | back to the corner |
| `N` | a new layout of blocks |
| `P` | pause |
| `M` | mute |
| `F` | full screen |
| `V` | switch between the two versions of the look (the page reloads) |
| `Tab` | show or hide the admin HUD |
| `1` `2` `3` | the modes: normal, slow-mo, fast |

With the HUD open the arrows belong to it: up and down pick a row (the title is the row above the first), left and
right change it or turn the page, shift for big steps, `Delete` puts a row back to its default. The mouse drags a bar,
the wheel takes single steps, a right click restores the default. What you change is kept in the browser.

## Two sizes of the same picture

`V`, the VERSION row on the HUD's FEEL page, or `?v=1` / `?v=3` in the address picks one; the browser remembers it.

| | version 1 | version 3 (the default) |
|---|---|---|
| size | 320 x 240 | 480 x 360 |
| the look | `piece.json` as written | the same `piece.json`, drawn with more pixels |

Nothing else differs: the same shaders, materials, palette and dither. `game.js` sets the size when it loads the
document, and scales the sky's star grid and the glint's arms with it. Version 1 is what was committed as 91a5420.

There is no version 2. It restyled the character (solid, flat tones) and outlined the ice, and it was dropped: it
looked like plastic and lost the picture's feel. The look is the reference piece's; changes to it are asked for, not
added.

## The files

| file | what it is |
|---|---|
| `piece.json` | the picture as an engine document: sky, board (raymarch), ramp dither. `still.html` shows it alone |
| `scene.wgsl`, `stones.wgsl`, `material.wgsl`, `sky.wgsl` | the distance field, the two stones, the ice and the character, space by view direction |
| `metrics.js` | every tunable number, declared once |
| `modes.json` | presets over the physics metrics |
| `physics.js` | the physics engine (pure JS) |
| `feel.js` | camera shake, freeze frame, flash, slow motion |
| `sound.js` | synthesised sound effects |
| `hud.js`, `font.js` | the admin panel and its bitmap lettering |
| `game.js` | input, the chase camera, the frame |
| `test.mjs` | `node --test games/ice-board/test.mjs` |

Nothing in `lib/`, `plugins/` or `tools/` is changed. `game.js` loads the document, wraps its `frame()` and writes
the moving things into its `"$"` params; the engine runner's own playback keys are stopped before they reach it.

## Adding to it

- **A metric:** one line in `METRICS` (`metrics.js`), then read `M.yourKey` where it matters. The HUD row, the saved
  value and the mode support come with it.
- **A mode:** an entry in `modes.json` with the metrics it sets. Modes touch the WORLD, CHARACTER and BLOCKS pages only.
- **A sound:** an entry in `SFX` (`sound.js`) and a line in its `on()` for the event that plays it.
- **An event:** push it to `world.events` in `physics.js`; `feel.js` and `sound.js` decide what it feels and sounds like.

## Limits, on purpose

Blocks stay upright: they fall, bounce, land, stack and melt, but do not tumble, and nothing pushes them yet. There is
one character; `world.characters` is a list and `addCharacter(world, 1)` puts a second on the far corner for phase 2.
