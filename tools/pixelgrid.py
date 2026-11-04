"""Pixel art as data: a reference's art pixels printed as ASCII, with run lengths per row and the sprites cut out
with their origins, so drawing it becomes transcription.

  python tools/pixelgrid.py arena-4351144                          # grid found by metrics.pixel_grid
  python tools/pixelgrid.py path/to/image.png --k 3 --phase 0,0    # or given
  python tools/pixelgrid.py arena-4351144 --rect 253,253,506,506   # one region (see trace pixel_grid.regions)
  options: --no-grid (runs and sprites only), --width 160 (ASCII columns per strip), --json out.json

Prints the art-pixel size and phase (where art pixels start, screen px); the palette, one character per colour
('.' = the most common, the ground); the art pixels as ASCII with row numbers; run lengths per row ("12. 3# 4."
= 12 ground, 3 ink, 4 ground); and the sprites (8-connected groups of non-ground art pixels) with their origin in
art pixels and in screen pixels, and their ASCII crops. Screen px = phase + art px × k (+ the rect's corner).
"""
import argparse, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))
import metrics as M

ROOT = Path(__file__).resolve().parent.parent
CHARS = ".#o+*=%@x:-~&$?!"


def load(target):
    if target.startswith("arena-"):
        items = json.loads((ROOT / "collection" / "manifest.json").read_text(encoding="utf-8"))["items"]
        e = next((e for e in items if e["id"] == target), None)
        if not e or not e.get("file"):
            sys.exit(f"{target} not in the manifest (or it has no file)")
        target = ROOT / e["dir"] / e["file"]
    return np.asarray(Image.open(target).convert("RGB"))


def art_pixels(img, k, phase):
    """the colour at the centre of every whole art pixel: (ny, nx, 3)"""
    px, py = phase
    ny, nx = (img.shape[0] - py) // k, (img.shape[1] - px) // k
    ys, xs = py + np.arange(ny) * k + k // 2, px + np.arange(nx) * k + k // 2
    return img[ys][:, xs]


def to_chars(art):
    """index image + palette: exact colours when there are ≤ 16, else the 16 a median cut finds"""
    flat = art.reshape(-1, 3)
    cols, inv, cnt = np.unique(flat, axis=0, return_inverse=True, return_counts=True)
    if len(cols) > len(CHARS):
        q = Image.fromarray(art).quantize(len(CHARS))
        idx = np.asarray(q).reshape(-1)
        pal = np.array(q.getpalette()[:len(CHARS) * 3]).reshape(-1, 3)
        cols, cnt = pal, np.bincount(idx, minlength=len(pal))[:len(pal)]
        inv = idx
    order = np.argsort(-cnt, kind="stable")                # the most common colour is the ground '.'
    rank = np.empty(len(order), int)
    rank[order] = np.arange(len(order))
    ids = rank[inv.reshape(-1)].reshape(art.shape[:2])
    palette = [{"char": CHARS[r], "hex": "#%02x%02x%02x" % tuple(int(v) for v in cols[o]), "count": int(cnt[o])}
               for r, o in enumerate(order) if cnt[o] > 0]
    return ids, palette


def runs(row):
    out, start = [], 0
    for i in range(1, len(row) + 1):
        if i == len(row) or row[i] != row[start]:
            out.append(f"{i - start}{CHARS[row[start]]}")
            start = i
    return " ".join(out)


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("target", help="manifest id (arena-123) or an image path")
    ap.add_argument("--k", type=int)
    ap.add_argument("--phase", help="x,y")
    ap.add_argument("--rect", help="x0,y0,x1,y1 in screen px")
    ap.add_argument("--no-grid", action="store_true")
    ap.add_argument("--width", type=int, default=160)
    ap.add_argument("--json")
    a = ap.parse_args()
    img = load(a.target)
    ox = oy = 0
    if a.rect:
        x0, y0, x1, y1 = (int(v) for v in a.rect.split(","))
        img, ox, oy = img[y0:y1, x0:x1], x0, y0
    if a.k:
        k, phase = a.k, [int(v) for v in (a.phase or "0,0").split(",")]
    else:
        pg = M.pixel_grid(img.astype(np.float32) / 255)
        if pg["size"] < 2:
            sys.exit("no art-pixel grid found (pixel_grid size 1): pass --k and --phase if you know them")
        k, phase = pg["size"], pg["phase"] or [0, 0]
        if pg.get("regions"):
            print(f"note: grids differ by region; this is the main one. Regions: "
                  + "; ".join(f"{r['rect']} k {r['size']} phase {r['phase']}" for r in pg["regions"]))
    ids, palette = to_chars(art_pixels(img, k, phase))
    ny, nx = ids.shape
    print(f"art pixels {k} px, phase ({phase[0]}, {phase[1]}) → {nx} × {ny} art px; screen px = ({ox + phase[0]} + {k}·i, {oy + phase[1]} + {k}·j)")
    print("palette: " + "  ".join(f"'{p['char']}' {p['hex']} ×{p['count']}" for p in palette))
    if not a.no_grid:
        for s in range(0, nx, a.width):
            cols = range(s, min(nx, s + a.width))
            print("\n     " + "".join(str(c // 10 % 10) if c % 10 == 0 else " " for c in cols))
            for j in range(ny):
                print(f"{j:4d} " + "".join(CHARS[v] for v in ids[j, s:s + a.width]))
    print("\nruns per row (count + char):")
    for j in range(ny):
        if (ids[j] != 0).any():
            print(f"{j:4d}  {runs(ids[j])}")
    lab, n = ndi.label(ids != 0, np.ones((3, 3), bool))
    sprites = []
    for i, sl in enumerate(ndi.find_objects(lab), start=1):
        if sl is None or (lab[sl] == i).sum() < 2:
            continue
        crop = np.where(lab[sl] == i, ids[sl], 0)
        j0, i0 = sl[0].start, sl[1].start
        sprites.append({"origin_art": [int(i0), int(j0)], "origin_px": [int(ox + phase[0] + i0 * k), int(oy + phase[1] + j0 * k)],
                        "size_art": [int(crop.shape[1]), int(crop.shape[0])], "rows": ["".join(CHARS[v] for v in r) for r in crop]})
    sprites.sort(key=lambda s: (s["origin_art"][1], s["origin_art"][0]))
    print(f"\n{len(sprites)} sprites (8-connected, ground '.' left out):")
    for s in sprites[:40]:
        print(f"\nsprite at art {s['origin_art']}, screen px {s['origin_px']}, {s['size_art'][0]} × {s['size_art'][1]} art px")
        if s["size_art"][0] <= a.width and s["size_art"][1] <= 80:
            print("\n".join("     " + r for r in s["rows"]))
    if len(sprites) > 40:
        print(f"\n… {len(sprites) - 40} more (use --json for all)")
    if a.json:
        Path(a.json).write_text(json.dumps({"k": k, "phase": phase, "offset": [ox, oy], "palette": palette,
                                            "grid": ["".join(CHARS[v] for v in r) for r in ids], "sprites": sprites}, indent=1), encoding="utf-8")
        print(f"\n→ {a.json}")


if __name__ == "__main__":
    main()
