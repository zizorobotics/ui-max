# Code Art Collection — Kickoff Conversation

Saved from the claude.ai chat on November 3, 2026 (UI-Design project), with the reel frames added.

## Summary

- **Goal:** Build a personal collection of creative-coding / generative-art UI videos to use as inspiration. Recreate each piece in code with Claude, then remix several pieces into new ones.
- **Inspiration:** An Instagram reel by rndyrbrts captioned "Built a system that turns taste into data and…". He collects code-art videos (from Tumblr, Pinterest and elsewhere), rebuilds each one with Claude, and combines several into something new.
- **Key finding:** His dashboard appears to use Are.na terminology ("blocks", "channels", a "529/535 BLOCKS VISIBLE" counter, "LOCAL · SOURCE · ARENA" tags on each card), so Are.na is probably a major source.
- **Next step:** Plan and build the scraper in a coding session, on this computer (the chat workspace can't reach Are.na, Tumblr or Pinterest).

## Reference screenshots

Frames from the reel. The chat described five; four were saved here (the "red/orange posters, white line studies, purple/blue glitch, green ASCII ring" frame is missing).

### 1. Dashboard overview
![Dashboard overview](reel-frames/01-dashboard-overview.webp)

A dark UI with neon-green accents. The top row of stat tiles reads "18", "2" and "1500.2 MB". Below it is a filter bar: "Search title, tags, providers, sources", "All classes", "All tags", "All linked channels", "Source order", and a counter of "529 / 535 BLOCKS VISIBLE". The grid of cards includes a "The shape of information" text card, colorful vertical waveform bars, a wireframe sphere, a dot on peach, a stippled sphere, a skull glitch collage, a neon wireframe city and a retro robot illustration. Each card has a filename, tags, a color-palette swatch row and green source tags.

### 2. Grid, readable labels
![Grid, readable labels](reel-frames/02-grid-readable-labels.webp)

An orange radial gradient, a rainbow conic gradient, a blue wireframe "VII, Anima Mundi" piece, orange cellular blobs, a blue sky piece, a pastel color wheel, a "Channel Reference" card, a halftone dot cloud and a striped sphere. Visible tags include "CHANNEL: SPECTRO-TRANSMISSION-FIELD", "LARGE-FORMAT", "HIGH-CHROMA", "MUTED-CHROMA", "PORTRAIT" and "TYPOGRAPHY-AS-IMAGE", plus a "LOCAL · SOURCE · ARENA" footer.

### 3. Grid, mid-scroll
![Grid, mid-scroll](reel-frames/03-grid-mid-scroll.webp)

Cream and minimal line pieces, a lavender dotted sphere, pastel blob/bottle shapes, a perspective-tunnel render and a blue glitch photo. Each card shows a metadata block and a palette swatch row.

### 4. Grid, more pieces
![Grid, more pieces](reel-frames/04-grid-more-pieces.webp)

A scattered particle field, a beige collage with a flower icon, a minimal line-stack, a pink/green abstract, a dot cluster, a wireframe 3D figure, a "Dustin" type card, an ASCII text pile, a blue block, letterform studies ("g g g"), a blob type mark, a pixel-type "ENNO" and a heatmap-style piece.

### What the system seems to do

Each collected piece becomes a "block" with metadata: the source (local / Are.na), a "channel" (an aesthetic family, such as SPECTRO-TRANSMISSION-FIELD or CHROMATIC-GLITCH-BLOOM), descriptive tags (HIGH-CHROMA, LIGHT-FIELD, ASCII…) and an extracted color palette. That's the "taste into data" part.

## Where to find these videos

Search terms: creative coding, generative art, ASCII / dithered images, particle clouds, wireframe 3D, glitch and shader effects, data-dashboard UIs.

- **Are.na** — probably his main source. Search channels like "creative coding", "generative", "ASCII", "dithering", "interface", "computational design"; follow the people behind good channels.
- **Cosmos (cosmos.so)** — Pinterest alternative popular with designers; leans hard toward this aesthetic.
- **Tumblr and Pinterest** — search "generative art gif", "creative code", "glitch art".
- **X/Twitter and Instagram** — #creativecoding, #generativeart, #genuary, #p5js, #touchdesigner, #shaderart, #threejs.
- **Code-first sites** — OpenProcessing, Shadertoy, CodePen: the live piece plus its source, ideal for recreating.

Tag each piece as you save it (technique, palette, mood). That tagging is the "taste into data" — later you can say "dithering from A, palette from B, motion from C."

## Advice & next steps

1. **Pick a first source.** Are.na is the best start: public API, and where the reel's collection seems to come from. Tumblr has an API too. Pinterest is the hardest to scrape.
2. **Scraper design:**
   - Input: a list of Are.na channels, Tumblr tags/blogs, or saved Pinterest boards.
   - Download each image, GIF or video into a local folder.
   - Store metadata per item (JSON or SQLite): source URL, title, author, source site, date saved.
   - Auto-extract a color palette (e.g. 5 swatches per item).
   - Tags: technique (ASCII, dither, particles, wireframe, glitch, gradient), chroma (high/muted), format (portrait/landscape), plus an "aesthetic family" grouping like the reel's channels.
3. **Browse it:** a dark-grid gallery UI with search and filters by tag, channel and source, like the dashboard above.
4. **Recreate:** feed individual pieces to Claude to rebuild in code (p5.js, three.js, GLSL shaders, canvas).
5. **Remix:** pick 2–3 pieces and combine traits.
