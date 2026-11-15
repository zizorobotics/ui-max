# UI references: where the grungy, noisy, tool-like interfaces live (research, 2026-11-09)

## What we are after
The panel in `sketches/chroma-field/9602191-drip-lobes`: a column of sliders with their values in a bitmap monospace
(`feedRate: 0.0118`, `c1r: 1.0` …), flat white bars on a dark translucent strip, laid over a blurred, grainy
reaction-diffusion field. The reference (arena-9602191, "Audio Visualizer by Superposition", a p5 sketch) came from the
Are.na channel **Tools for Generative Design** (`yana/tools-for-generative-design`, 22 blocks, 148 followers). That is the
first lesson: the look is *tool UI*, not designed UI. dat.GUI, Tweakpane, lil-gui, ImGui, Max/MSP, TouchDesigner, tracker
software, camcorder and CCTV on-screen text, debug overlays, game settings menus. It reads as new because nobody designs it
to be looked at, and it reads as grungy because it sits on top of noisy pictures and screens. The adjacent families the user
named: game-engine and GTA-era menus (Y2K, The Designers Republic), FUI and HUDs, cassette futurism, terminals.

## Sources, ranked by fit and by how scrapable they are

### 1. Are.na (fits best, and `scraper/arena.py` already does it)
Public channels need no login; the API is `https://api.are.na/v2`. The channel-search endpoint answers freely; the
contents endpoint (`/channels/<slug>/contents`) refused quick bursts of browser `fetch` calls (403 from the CDN) but answers
page loads and the scraper's paced requests (0.3 s sleep), which collected the whole art set on 2026-11-03.
`status: closed` only means others cannot add blocks; every channel below is published and readable.

Channels found by API search on 2026-11-09, with a visual check of the first screen where marked (★ = looked at):

| channel | url slug | blocks | followers | read |
|---|---|---|---|---|
| Digital Interfaces • DOS • HUD ★ | `erwin-sanvictores/digital-interfaces-dos-hud` | 84 | 186 | dense technical screens, Evangelion HUDs, oscilloscope data: the closest to the panel's grain |
| terminal ★ | `no-analog/terminal-mqtka2okzma` | 102 | 45 | "sci-fi user interfaces / data visualization": DOS-era screens, probe imagery with data overlays, diagrams |
| sci-fi-hud ★ | `miro-kroner/sci-fi-hud` | 288 | 241 | open channel; dark data screens, radar scopes, film FUI (BLIND); mixed with Tumblr gifs |
| HUD | `vincent-drayne/hud-xgxiep5jzwc` | 307 | 71 | not looked at; the largest HUD channel |
| FUI+ | `kyuri-shin/fui-4juwyutzzfq` | 121 | 34 | "surveillance systems, machine vision, military drones, old oscilloscopes, holograms, waves, data" |
| FUI | `sam-dal-monte/fui-blefelchw6s` | 84 | 25 | not looked at |
| HUD / FUI Design | `josh-wesey/hud-fui-design` | 64 | 29 | not looked at |
| C://﹝HUD﹞ ★ | `archive-54/c-hud` | 78 | 24 | cleaner sci-fi FUI, Dribbble and Figma sources: lower priority |
| game ui ★ | `a-cook/game-ui-c0prhfi4imq` | 477 | 75 | collaborative; real game screens (JRPG menus, HUDs); broad, needs the quality filter |
| Game UI | `mags-jia/game-ui-faz2tk8eto4` | 127 | 5 | not looked at |
| ui – game ui, fui | `nikita-pashinsky/ui-game-ui-fui` | 30 | 37 | not looked at |
| anime interfaces | `ky-decker/anime-interfaces-qnbnimspwp4` | 245 | 116 | "computers, HUDs, control panels from Evangelion, Cowboy Bebop…": the drawn-screen texture |
| cyber interfaces and lines | `max-maria/cyber-interfaces-and-lines` | 177 | 80 | "80's cyber UI of old computers and lines" |
| Cassette Futurism | `evan-collins-1522646491/cassette-futurism` | 160 | 181 | CARI's own; hardware and screens of the 70s–80s |
| i see Cassette Futurism (cyber.net.retro) | slug `i-see-cassette-futurism-cyber-net-retro` (owner not captured; the search `cassette futurism` lists it) | 88 | 20 | "terminal aesthetic, the transition from analog to digital, CRT monitors" |
| Sci Fi Control Panels | `matthew-j-tambellini/sci-fi-control-panels` | 97 | 9 | panels, switches, lamps |
| favorites from unsecured cctv cameras | `eric-couture-5zn78wmr2i8/favorites-from-unsecured-cctv-cameras` | 274 | 90 | the OSD text over grainy video, exactly the texture of the panel |
| CCTV / SECURITY CAM / THERMAL IMAGING / NIGHT VISION | `tristan-_-walczak/cctv-security-cam-thermal-imaging-night-vision` | 130 | 60 | same family |
| INSECURE CCTV | `fergus-arundel/insecure-cctv` | 86 | 32 | same family (insecam screenshots) |
| WINAMP | `splitends-8707/winamp-gtmojzsjtde` | 188 | 20 | skins; points at skins.webamp.org |
| gui dream ★ | `joshua-kopin/gui-dream` | 410 | 42 | media archaeology, old software, portals: broad but authentic |
| gui fetish: visuals | `emi-carrillo/gui-fetish-visuals` | 210 | 12 | not looked at |
| Potential GUI inspo | `tim-nicholas-2bvi5hvfvso/potential-gui-inspo` | 177 | 23 | "non-UI things that give me UI ideas" |
| expressive interface design | `justin-scherer/expressive-interface-design` | 450 | 51 | the largest interface channel; not looked at |
| interface design for deep time | `sadie-bernstein/interface-design-for-deep-time` | 226 | 45 | "speculative ui, scifi ui" |
| Interface Design | `joshuasoehn/interface-design-hedpjlfzon8` | 290 | 127 | not looked at |
| cyberpunk / futuristic ui | `gast-alba/cyberpunk-futuristic-ui` | 51 | 55 | not looked at |
| ⍝ UI • Cyberpunk/Post-Communist • Interface • ☭ | `omdd/ui-cyberpunk-post-communist-interface` | 61 | 14 | not looked at |
| Vectorheart ★ | `evan-collins-1522646491/vectorheart-eqxlv27j7xo` | 364 | 306 | The Designers Republic's Y2K vector language: print and covers more than screens, but the GTA-era look |
| studio / the designers republic | `jake-lamothe/studio-the-designers-republic` | 173 | 65 | TDR |
| WIPEOUT - The Designers Republic | `hdmirror-000/wipeout-the-designers-republic` | 29 | 25 | the game's menus and graphics |
| physical-interfaces ★ | `alex-see/physical-interfaces-tpchmfrjllq` | 233 | 90 | hardware (phones, cockpits, devices): tangential, not screens |
| generators | `ertekin-erdin/generators-h1p7uuqd1gu` | 166 | 138 | creative-coding tools; sliders over canvases likely |
| generative tools | `ella-rosenblatt/generative-tools-0pfgkxvepha` | 85 | 9 | same |
| creative code - libraries, tools, tutorials | `marius-watz/creative-code-libraries-tools-tutorials` | 100 | 10 | same |
| Tools for Generative Design | `yana/tools-for-generative-design` | 22 | 148 | where the drip lobes came from |

Searches that found nothing worth keeping: dat.gui, debug ui, sliders (slide decks), settings menu, synth interface,
viewfinder, y2k, surveillance, tracker (habit trackers), camcorder (personal camrolls).

**How to scrape.** Two ways with the existing tool, into a collection of its own so the UI set never mixes with the art set:
```
python scraper/arena.py --collection collection-ui discover --keywords scraper/keywords-ui.txt --dry-run
python scraper/arena.py --collection collection-ui discover --keywords scraper/keywords-ui.txt --per-channel 40 --max-items 600
python scraper/arena.py --collection collection-ui channel digital-interfaces-dos-hud terminal-mqtka2okzma ... --limit 60
```
`discover` vets each term's channels by blocks (≥ 12), followers (≥ 10) and the share of visual blocks (≥ 0.55), and stops
a channel after 15 rejects; `channel` takes the curated list above as is. The keyword file is the draft
`scraper/keywords-ui.txt` (a channel's title must contain one of its words, so the broad words stay out).

### 2. The Winamp Skin Museum (skins.webamp.org)
65,000 skins at launch, about 100,000 now: the grungiest, most "new" 1998–2005 UI there is, each a 275 × 116 px bitmap
with sliders, a visualiser and a playlist. The museum runs on a GraphQL API at `https://api.webamp.org/graphql` (skin
metadata, screenshot and download URLs); the skins themselves are the Internet Archive collection
`https://archive.org/details/winampskins`, whose search API (`https://archive.org/advancedsearch.php?q=collection:winampskins&output=json`)
and item files are made for bulk use. Scrape the Internet Archive, not the museum's pages.

### 3. CARI, the Consumer Aesthetics Research Institute (cari.institute)
Named aesthetics with galleries and a timeline: Vectorheart (TDR, Bionic Systems), Cassette Futurism, Y2K, Frutiger Aero,
Gen X Soft Club. Each page lists its own Are.na channel under `consumer-aesthetics-research-institute/…`
(Vectorheart: `vectorheart-jihg-te4-ow`), so the Are.na route covers it. Their FAQ says the artifacts are for research and
reference and that rights holders keep their copyright: reference material, not a dataset to publish.

### 4. Game UI Database (gameuidatabase.com)
Edd Coates's reference tool: 1,992 games, 79,351 screens, 2,554 videos, filterable by screen type (Settings Menu, Settings
Options, Button Layouts, HUD, Modals…), controls, textures, patterns, colour. The best place to *look* for settings menus
and sliders. Not scrapable: the browse pages sit behind a Cloudflare bot check (a 403 "security verification" page on
every listing), and it is one person's labour of love. Browse by hand, cite screens by URL, or write to him.

### 5. Interface In Game (interfaceingame.com)
A volunteer project: screenshots and videos per game at `interfaceingame.com/games/<slug>/`, sortable by genre, element and
theme. Smaller and slower than the Game UI Database; contact `interfaceingame@gmail.com`. If anything, a gentle scrape of
a few game pages chosen by hand (Wipeout, Metal Gear Solid, Deus Ex, Signalis, NieR, Death Stranding), not the site.

### 6. FUI blogs
HUDS+GUIS (`hudsandguis.com`, Jono Yuen): one post per film or game (The Expanse, Andor, Aquaman, Hitman); Squarespace images,
easy to pull per post, but film FUI is the glossy end of the spectrum. Kit FUI (dead since about 2015; a database of film and
game interfaces, now only through the Wayback Machine). `scifiinterfaces.com`: analysis, not a gallery.

### 7. Music trackers and audio tool UIs
FastTracker II, Impulse Tracker (Schism), Renoise, Buzz: dense text-mode and bitmap UIs with sliders and scopes. No single
archive; Renoise's own screenshots page, the Schism Tracker wiki, the Vogons "trackerbase" thread, and demoscene
screenshots on pouet.net. Worth an Are.na search for channels later ("tracker" finds habit trackers today).

### 8. Tumblr
Tags such as `#glitchcore`, `#vhs aesthetic`, `#fui`, `#hud`, `#2000s aesthetic` hold a lot of this material (half of the
sci-fi-hud channel's blocks are Tumblr gifs). The Tumblr API needs an application key and has rate limits; a later step.

### Not worth it
Dribbble and Behance FUI collections (commercial templates and mockups, the look the user does not want), Pinterest (hostile
to scraping, source-less), stock "camcorder overlay" packs.

## The shortlist (after the dry-run of 2026-11-09, 19:25)
`discover --dry-run` with the keyword file passed 24 channels (two per term; the control-panel and retro-interface terms
found nothing distinctive). The user's rule: the best only, nothing redundant. One channel per theme, the broad ones capped:

| channel | slug | blocks | why | limit |
|---|---|---|---|---|
| Digital Interfaces • DOS • HUD | `digital-interfaces-dos-hud` | 84 | dense technical screens, the closest to the panel | 60 |
| terminal | `terminal-mqtka2okzma` | 102 | DOS-era data screens, probe imagery with overlays | 60 |
| FUI+ | `fui-4juwyutzzfq` | 121 | surveillance, machine vision, oscilloscopes | 60 |
| favorites from unsecured cctv cameras | `favorites-from-unsecured-cctv-cameras` | 274 | OSD text over grainy video | 60 |
| anime interfaces | `anime-interfaces-qnbnimspwp4` | 245 | drawn screens, Evangelion and Cowboy Bebop HUDs | 40 |
| cyber interfaces and lines | `cyber-interfaces-and-lines` | 177 | 80s cyber UI of old computers | 40 |
| sci-fi-hud | `sci-fi-hud` | 288 | the big HUD channel, film FUI mixed in | 30 |
| Tools for Generative Design | `tools-for-generative-design` | 22 | where the drip lobes came from | 22 |
| generators | `generators-h1p7uuqd1gu` | 166 | creative-coding tools, sliders over canvases | 40 |
| WINAMP | `winamp-gtmojzsjtde` | 188 | skins, the grungiest player UI | 40 |
| Vectorheart | `vectorheart-eqxlv27j7xo` | 364 | TDR's Y2K language, the GTA-era look (graphic more than UI) | 30 |
| game ui | `game-ui-c0prhfi4imq` | 477 | real game menus; generic, so capped | 30 |

Dropped as redundant or weaker: the second CCTV channel (thermal and night vision, the same family), the second
Cassette Futurism (30 blocks) and CARI's second Vectorheart (66), `gui-dream` (media archaeology, broad), `terminal-ruins`
(unknown subject), `cyberpunk-futuristic-ui` (Dribbble-leaning), `gui-for-the-cartesian-theater` (mind maps, 65 % visual),
`ui-game-ui-fui` and `GAME UI` (15–30 blocks), `cassette-futurism` (hardware photographs more than screens: worth a look
later, not now). About 500 blocks before the scraper's duplicate and size filters; expect 350–400 kept.

```
python scraper/arena.py --collection collection-ui channel digital-interfaces-dos-hud terminal-mqtka2okzma fui-4juwyutzzfq favorites-from-unsecured-cctv-cameras --limit 60
python scraper/arena.py --collection collection-ui channel anime-interfaces-qnbnimspwp4 cyber-interfaces-and-lines generators-h1p7uuqd1gu winamp-gtmojzsjtde --limit 40
python scraper/arena.py --collection collection-ui channel sci-fi-hud vectorheart-eqxlv27j7xo game-ui-c0prhfi4imq tools-for-generative-design --limit 30
```

## The user's reading of the shortlist (2026-11-09, on the dry-run page's strips) and the weights the scrape ran with
- **Loved, taken whole (60 each):** Digital Interfaces • DOS • HUD, terminal, FUI+.
- **The ones to take more of (100 each):** `generators` ("the one we want to be scraping more of": creative-coding tool
  sliders over canvases, the lobe-generator kind) and `game ui` ("the best one": colour codes and creative UI designs).
- **Winamp (50):** "looks amazing, definitely different": good for colour schemes more than for layouts.
- **Cyber interfaces and lines (30):** cool; the "mental toxicity level" screen, the space one, the last one.
- **sci-fi-hud (30):** the core-critical screen, the drawn girl, the eye (hard to replicate a human eye), the RH400 control
  system BIOS, the BLIND screens; but careful: not many pictures of people, we want interfaces.
- **Vectorheart (30):** not bad, but take the right ones (the UI-like screens, not the print covers).
- **Unsecured CCTV (20):** possible, but most will need filtering out; rarely useful.
- **Anime interfaces (15):** some, not many: the timer, the emergency screen.
- **Tools for Generative Design (10):** the screenshotted panel is the thing, but we already have a lot of this.

The rule from the reading: interfaces and UIs, not people. After the scrape, prune by eye on a contact sheet
(`scraper/sheet.py`, `scraper/review.py`), the way the art set was curated.

**The scrape (2026-11-09, 21:31–21:49, seven paced passes)** collected 565 blocks: 293 images, 120 gifs, 90 videos,
38 embeds, 24 links (2.1 GB with the videos and their frames; originals, frames and previews are gitignored). Pruned by
eye on the contact sheets in `collection-ui/_sheets/`: 57 removed and recorded in `collection-ui/arena/_rejected.json`
so a re-scrape skips them: photographs and portraits of people (Winamp's eight photo skins, film stills, a soldier,
pilots, a scanned man, speakers in talk recordings), web pages stored as link previews (Twitter, Pinterest, blogs, the
Game UI Database's front page), CCTV scenery without on-screen text, book covers, a bust, a logo. 508 left: generators
100, game ui 84, FUI+ 58, Digital Interfaces • DOS • HUD 57, terminal 57, Winamp 42, sci-fi-hud 29, cyber interfaces 26,
Vectorheart 23, anime interfaces 12, CCTV 10, Tools for Generative Design 10. Kept on purpose: drawn characters inside
interfaces (anime cockpits, Winamp's anime skins), faces that are part of a UI (ID cards, squad members), hands on
devices, and the two eyes with reticles. Nothing of this is in git yet beyond the manifest-sized JSON.

**What the user saw in it (2026-11-09, late):** a vibe family the engine has not touched: interfaces with their own
layout structure (the electric grid UIs, the Batmobile UI, Connor Campbell's Nike Air panel, Zone of the Enders, Metal
Gear Solid's menus) and the fighter-jet HUD ("almost like from a film"). The next adventure: these need their own
metrics, as the 13 vibes did, and the engine will score near 0–20 on them until it learns the structures.

## Where to start
1. Run the `discover` dry-run with the UI keyword file and read which channels pass; add the ★ channels by hand with `channel`.
2. Pull the Internet Archive's winampskins metadata and a few hundred skin screenshots.
3. Look at the Game UI Database by hand for settings menus with sliders (Wipeout, Ridge Racer Type 4, Metal Gear Solid,
   Signalis, NieR: Automata, Death Stranding) and note the URLs; the engine's own UI pieces can be measured against them.
