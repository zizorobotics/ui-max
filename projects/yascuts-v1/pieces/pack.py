# Packs each captured loop into one light sprite sheet for the site: the art pixels (the 2 px cells taken once), the key
# colour turned into transparency, the sheet cropped to the ink, an indexed PNG. Writes yascuts-import/public/uimax/ and
# the list the page's player reads (src/components/home-v1/sprites.ts). Run from the UI-Design folder:
#   python projects/yascuts-v1/pieces/pack.py
import glob
import json
import os

import numpy as np
from PIL import Image

ROOT = os.getcwd()
PIECES = os.path.join(ROOT, "projects", "yascuts-v1", "pieces")
SITE = os.path.join(ROOT, "yascuts-import")
OUT = os.path.join(SITE, "public", "uimax")
TS = os.path.join(SITE, "src", "components", "home-v1", "sprites.ts")
CELL = 2

# name, renders folder, keyed (magenta → transparent, cropped to the ink), columns, segments the page plays
JOBS = [
    # ("wordmark", "wordmark/renders", False, 6, {}),   the big YAS CUTS sign over the hero: taken off the page 2026-11-15
    # ("sign", "sign/renders", False, 8, {}),   CUT TO YOUR DESTINATION on a chequered strip: taken off the page "for now"
    # near: a second capture with only the near half; its outline cuts a second sheet (shears-near) out of the whole
    # picture, which the page lays over the strip the shears are about to cut. mouth: where that strip passes.
    ("shears", "shears/renders", True, 7, {"near": "shears/renders-near", "mouth": 0.66}),
    ("pole", "pole/renders", True, 10, {}),
    # ("scissors", "scissors/renders", True, 8, {}),   the scissors on their lying board: replaced by sign + shears
    ("spray", "spray/renders", True, 6, {"enter": [0, 24], "idle": [24, 36], "tipToward": [-0.79, 0.61]}),
    # not on the page since 2026-11-15 (the user chose the ink for WHY? and dropped the cubes); the pieces remain:
    # ("why", "why/renders", True, 8, {"enter": [0, 24], "idle": [24, 60]}),
    # ("cube-gold", "cube/renders-0", True, 8, {"enter": [0, 24], "idle": [24, 48]}),   (and -steel renders-1, -coal renders-2)
]
for d in sorted(glob.glob(os.path.join(PIECES, "tags", "*", "renders"))):
    name = os.path.basename(os.path.dirname(d))
    JOBS.append(("tag-" + name.replace("_", "-"), os.path.relpath(d, PIECES).replace("\\", "/"), True, 4, {}))


def load(folder):
    files = sorted(glob.glob(os.path.join(PIECES, folder, "frame_*.png")))
    return [np.array(Image.open(f).convert("RGB"))[::CELL, ::CELL] for f in files]


def is_key(stack):
    return (stack[..., 0] > 240) & (stack[..., 1] < 20) & (stack[..., 2] > 240)


def pack(name, folder, keyed, cols, segments):
    frames = load(folder)
    if not frames:
        print(f"skip {name}: no frames in {folder}")
        return None
    stack = np.stack(frames)                                    # n, h, w, 3
    n, h, w, _ = stack.shape
    alpha = np.ones((n, h, w), dtype=bool)
    box = (0, h, 0, w)
    if keyed:
        alpha = ~is_key(stack)
        ink = alpha.any(axis=0)
        ys, xs = np.where(ink)
        y0, y1, x0, x1 = max(ys.min() - 1, 0), min(ys.max() + 2, h), max(xs.min() - 1, 0), min(xs.max() + 2, w)
        box = (y0, y1, x0, x1)
        stack, alpha = stack[:, y0:y1, x0:x1], alpha[:, y0:y1, x0:x1]
        n, h, w, _ = stack.shape
    segments = dict(segments)
    extra = {}
    near_folder = segments.pop("near", None)
    share = segments.pop("mouth", None)
    near = None
    if near_folder:
        # the same frames with the near half alone: where it shows, the whole picture's pixels are the near sheet
        alone = np.stack(load(near_folder))[:, box[0]:box[1], box[2]:box[3]]
        if alone.shape != stack.shape:
            raise SystemExit(f"{name}: {near_folder} does not match {folder}")
        near = alpha & ~is_key(alone)
        if share is not None:
            # the mouth, in each frame: from the screw (the brass: the pixels far redder than blue) `share` of the way
            # to the middle of the two tips (each half's leftmost point)
            mouths = []
            for i in range(n):
                brass = alpha[i] & (stack[i, ..., 0].astype(int) - stack[i, ..., 2].astype(int) > 70)
                by, bx = np.where(brass)
                ny, nx = np.where(near[i])
                fy, fx = np.where(alpha[i] & ~near[i])
                a, b = int(np.argmin(nx)), int(np.argmin(fx))
                tx, ty = (nx[a] + fx[b]) / 2, (ny[a] + fy[b]) / 2
                mouths.append((bx.mean() + share * (tx - bx.mean()), by.mean() + share * (ty - by.mean())))
            extra["mouth"] = [round(float(np.mean([m[0] for m in mouths])), 1), round(float(np.mean([m[1] for m in mouths])), 1)]
            drift = max(abs(m[0] - extra["mouth"][0]) for m in mouths), max(abs(m[1] - extra["mouth"][1]) for m in mouths)
            print(f"{name}: mouth at {extra['mouth']}, wandering {drift[0]:.1f} x {drift[1]:.1f} art pixels over the frames")
    entry = sheet_of(name, stack, alpha, keyed, cols)
    toward = segments.pop("tipToward", None)
    if toward is not None:
        # the picture's furthest point in that direction (the spray bottle's nozzle), in the cropped frame's art pixels,
        # read off the frame at rest: the page hangs the picture by it
        rest = alpha[segments.get("idle", [0])[0]]
        ys, xs = np.where(rest)
        far = int(np.argmax(xs * toward[0] + ys * toward[1]))
        entry["tip"] = [int(xs[far]), int(ys[far])]
    if segments.pop("pivot", False):
        # what the picture turns about (the shears' screw): the middle of the pixels that are covered in every frame
        ys, xs = np.where(alpha.all(axis=0))
        if len(xs):
            entry["pivot"] = [round(float(xs.mean()), 1), round(float(ys.mean()), 1)]
    entry.update(extra)
    entry.update(segments)
    out = {name: entry}
    if near is not None:
        out[name + "-near"] = sheet_of(name + "-near", stack, near, True, cols)
    return out


def sheet_of(name, stack, alpha, keyed, cols):
    n, h, w, _ = stack.shape
    cols = min(cols, n)
    rows = (n + cols - 1) // cols
    sheet = np.zeros((rows * h, cols * w, 3), dtype=np.uint8)
    mask = np.zeros((rows * h, cols * w), dtype=bool)
    for i in range(n):
        r, c = divmod(i, cols)
        sheet[r * h:(r + 1) * h, c * w:(c + 1) * w] = stack[i]
        mask[r * h:(r + 1) * h, c * w:(c + 1) * w] = alpha[i]
    # an indexed picture: index 0 is transparent, the rest are the colours that occur
    flat = sheet.reshape(-1, 3)
    colours, inverse = np.unique(flat[mask.reshape(-1)], axis=0, return_inverse=True)
    if len(colours) > 255:
        raise SystemExit(f"{name}: {len(colours)} colours, more than an indexed sheet holds")
    index = np.zeros(flat.shape[0], dtype=np.uint8)
    index[mask.reshape(-1)] = inverse.reshape(-1).astype(np.uint8) + 1
    img = Image.fromarray(index.reshape(sheet.shape[0], sheet.shape[1]), mode="P")
    palette = [0, 0, 0] + colours.reshape(-1).tolist()
    img.putpalette(palette + [0] * (768 - len(palette)))
    dest = os.path.join(OUT, name + ".png")
    if keyed:
        img.save(dest, optimize=True, transparency=0)
    else:
        img.save(dest, optimize=True)
    kb = os.path.getsize(dest) / 1024
    print(f"{name}: {n} frames of {w} x {h}, {len(colours)} colours, {cols} x {rows} sheet, {kb:.0f} KB")
    return {"src": f"/uimax/{name}.png", "w": int(w), "h": int(h), "cols": int(cols), "count": int(n), "fps": 20}


os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.dirname(TS), exist_ok=True)
manifest = {}
for job in JOBS:
    e = pack(*job)
    if e:
        manifest.update(e)
with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf8") as f:
    json.dump(manifest, f, indent=1)
with open(TS, "w", encoding="utf8") as f:
    f.write("// Written by UI-Design/projects/yascuts-v1/pieces/pack.py: the sprite sheets baked from the UI Max pieces.\n")
    f.write("// w and h are one frame in art pixels; enter and idle are [from, to) frame ranges.\n")
    f.write("export type Sprite = { src: string; w: number; h: number; cols: number; count: number; fps: number; enter?: number[]; idle?: number[]; tip?: number[]; pivot?: number[]; mouth?: number[] };\n")
    f.write("export const SPRITES = " + json.dumps(manifest, indent=1) + " as const satisfies Record<string, Sprite>;\n")
    f.write("export type SpriteName = keyof typeof SPRITES;\n")
total = sum(os.path.getsize(os.path.join(OUT, n + ".png")) for n in manifest) / 1024
print(f"{len(manifest)} sheets, {total:.0f} KB in all -> {os.path.relpath(OUT, ROOT)}")
