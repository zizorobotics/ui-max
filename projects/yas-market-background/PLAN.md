# Hero 3: the YAS Marketplace background

The YAS portfolio shows one product per tab:
- Hero 1 (`projects/yas-y-background`) is the lacquer Y, violet.
- Hero 2 (`projects/yas-cuts-background`) is YASCuts' bar, brown and gold.
- Hero 3 is YAS Marketplace's background.

## The brief (the user, 2026-12-14)

"Now the same thing, but this time I want you to actually model an iPhone for the YAS Marketplace thing. The iPhone
should just be like cinematic, and pick also a color for YAS Marketplace ... think about that color as well for me."

The answers to the questions, the same day:
- **Colour:** deep teal, my recommendation. It comes from Marketplace's own site, teal on navy.
- **Motion:** a slow sway, turning about 35° and back.
- **Screen:** off, black glass.
- **Placement:** big, in the right half, cropped by the bottom.

## How it is built

- **The phone** (`phone.js`): an iPhone Pro-style phone from its proportions, 70.6 × 146.6 × 8.25 mm, scaled 0.02
  units/mm so it stands 2.9 tall like the Y. It has no logo.
  - The parts:
    - the body: a rounded rectangle (corner radius 10.5 mm), its edges contoured with a 1.6 mm radius, the faces flat;
    - the camera plateau, 37 mm wide, raised 1.2 mm;
    - three lenses: domed glass in metal collars that stand 0.4 mm proud;
    - the flash and the sensor;
    - four side buttons.
  - Built by `slab` (a plan outline swept by a rounded edge, faces filled by shrinking rings) and `lathe`, with
    explicit normals.
  - Materials: 0 the glass (Hero 1's lacquer), 1 the metal (the frame band, the collars, the buttons).
  - `test-phone.mjs` checks the dimensions, the unit normals, that normals lie along their triangles and face out, and
    the materials.
- **The metal:** Hero 1's tracer gained an opt-in second material, `tracerWGSL({ metal: true })`: one GGX lobe with a
  coloured F0 in `U.metal`. It is chosen per triangle by `TRIS[i].w`, the slot `bvh.js` left for the original index,
  which nothing read. Heroes 1 and 2 compile the same code as before. The metal is a dark titanium, F0 0.42, roughness
  0.16.
- **The light** (`look.js`): Hero 1's lights at their own luminance, re-hued with Hero 2's `lightsOf`/`backdropOf`:
  - **tealDeep:** boxes `#1d6f6c`, strips `#cdeee8`, back rim `#59c9b8`, room `#0c3636`, gain 0.8.
  - Sheets `measure/looks1.png` (petrol, teal, navy) and `looks2.png`: plain teal burned the big panel's reflection
    to an electric aqua, so the gain came down and the hue went deeper.
  - No light is pushed out: the phone is compact, standing where the Y stood.
- **The pose** (`timeline.js`):
  - The camera keeps Hero 1's eye, turned yaw −7.5°, pitch −2°.
  - The phone: turn [−22, 22, −16], shift [0, −0.72, −0.4].
  - The +22° tilt (the top leaning away) turns the back glass towards Hero 1's big panel below the object. At −8° the
    back reflected only the dark behind the camera (`measure/tilt1.png`).
  - The sway adds 35° of yaw (a cosine: out by 10 s, back by 20 s) and a ±3° pitch drift, with a 1.1× dolly at the
    turn's far end. The teal reflection rises, slides and recedes across the lower back glass (`measure/sway1.png`).
- **Framing** (`measure/frame.mjs`, `test-timeline.mjs`):
  - x from 884 px, top margin 89 px or more, at least 187 px off the bottom, at most 34 px past the right edge.
  - The loop closes and the motion is smooth.
- **The render:** Hero 1's `render.mjs --sketch projects/yas-market-background --set look=4` at 1024 spp. Hero 1's
  `encode.mjs --aq 3` builds the site files.

## On the site

The YASCuts-only film layer became `.product-film[data-film=…]`, from `PRODUCT_FILMS` in `app/showroom.tsx`:
- One layer per product with a film: `cuts` → `yascuts-background`, `market` → `yasmarket-background`.
- `public/script.js` plays only the film on show and restarts a product's film when the product is chosen.
- `public/style.css`:
  - the layer fades in over 1.2 s, and its still covers it when the film does not play;
  - the violet wash is off on both products;
  - `--tint-market` is teal (`#2a9590`), so the panel is dark teal and the accent pale teal;
  - a dark teal snapshot base.
