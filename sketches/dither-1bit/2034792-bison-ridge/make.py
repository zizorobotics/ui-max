"""Writes slide.wgsl: in each column of the engraving the part above a gap falls a pixel a frame into it and stops when it
lands. The falls and the split rows are the gif's own (roll.py measured each column's fall, split.py the row where its
gap begins, both against frame 305, into split.json; blank columns never move).

  python sketches/dither-1bit/2034792-bison-ridge/make.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sp = json.loads((HERE / "split.json").read_text(encoding="utf-8"))
ink = np.array(Image.open(HERE / "bison.png").convert("L")) < 128
H, W = ink.shape
blank = ink.sum(0) == 0
stops = np.where(blank, 0, np.array(sp["D"])).astype(int)
splits = np.where(blank | (stops == 0), H, np.array(sp["split"])).astype(int)
print("columns", W, "blank", int(blank.sum()), "stops 0..", int(stops.max()), "never move", int(((stops == 0) & ~blank).sum()))


def wgsl_table(v):
    return ",\n".join("  " + ", ".join(str(int(a)) for a in v[k:k + 24]) for k in range(0, W, 24))


table = wgsl_table(stops)
split_table = wgsl_table(splits)
wgsl = f"""// The bison sinking into a ridge (arena-2034792): in every column of the engraving the part above a gap (SPLIT[x], the
// row where the gap begins) falls one pixel a frame into it and stops when it lands, after STOP[x] pixels; legs and
// hooves below the gap stay put, white comes in at the top. Columns with no gap (the legs run up into the body) never
// move and stand as the peaks; the hatching shears between columns that fell different depths into steep rock-face
// streaks; the gaps between the legs close, so the animal ends as a ridge with its hooves along the bottom. Pixels are
// only moved, never made: the engraving (@src, frame 0 of the gif) is read texel by texel. STOP and SPLIT are the gif's
// own (make.py writes them from roll.py's and split.py's fits); U.speed px per frame, U.depth scales every fall (0 =
// the bare engraving), U.wrap 1 rolls whole columns instead (what falls off the bottom comes back at the top).

const STOP = array<f32, {W}>(
{table});
const SPLIT = array<i32, {W}>(
{split_table});

@fragment fn fs(i: VSOut) -> @location(0) vec4f {{
  let size = vec2i(textureDimensions(src));
  let p = vec2i(floor(i.pos.xy));
  let x = clamp(p.x, 0, size.x - 1);
  let fr = floor(F.frame + 0.5);
  let d = i32(min(fr * U.speed, floor(STOP[x] * U.depth + 0.5)));
  var y = p.y;
  if (U.wrap > 0.5) {{
    y = (p.y - d + size.y * 4) % size.y;
  }} else if (p.y < SPLIT[x] + d) {{
    y = p.y - d;
    if (y < 0) {{ return vec4f(U.paper, 1.0); }}
  }}
  let c = textureLoad(src, vec2i(x, y), 0).rgb;
  // the shimmer: the gif's encoder re-dithers what changed, so ink in a falling column prints grey (#333333) on a fresh
  // U.grey share of its pixels every frame, and keeps the last throw once the column has landed; a column that never
  // moves keeps the engraving's own greys
  let stop = i32(floor(STOP[x] * U.depth + 0.5));
  let falling = U.wrap > 0.5 || p.y < SPLIT[x] + d;
  if (stop == 0 || fr < 0.5 || !falling || U.grey <= 0.0 || luma(c) > 0.5) {{ return vec4f(c, 1.0); }}
  let when = u32(min(fr, f32(stop)));
  let g = rand1((u32(x) * 73856093u) ^ (u32(p.y) * 19349663u) ^ (when * 83492791u + 17u)) < U.grey;
  return vec4f(select(vec3f(0.0), U.greyInk, g), 1.0);
}}
"""
(HERE / "slide.wgsl").write_text(wgsl, encoding="utf-8")
print("-> slide.wgsl")
