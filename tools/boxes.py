"""Measure a reference for flat pieces: where its marks are, to a fraction of a pixel. No GPU.

  python tools/boxes.py arena-<id> boxes [x0 y0 x1 y1] [--dark | --light] [--min 4] [--frame k]
  python tools/boxes.py arena-<id> line h <y> <x0> <x1> [--frame k] [--level 0.5]
  python tools/boxes.py arena-<id> line v <x> <y0> <y1> [--frame k] [--level 0.5]
  python tools/boxes.py arena-<id> colours [x0 y0 x1 y1] [--frame k]

boxes   every mark (a letter, a block, a dot) in the region: its sub-pixel ink box [x0, y0, x1, y1] in the reference's pixels,
        ready for a glyphs "box", a shape's "rect" (as x, y, w, h) or a collage text "box"; in reading order. Marks are the
        rarer tone of the region unless --dark / --light says which; --min drops specks below that many pixels.
line    where the tone crosses the level along one row (h) or column (v), sub-pixel: "D" into dark, "L" into light. Block
        edges, rule positions, the steps of nested outlines (a tunnel's rings).
colours the exact colours that cover the region, by share (flat pieces use few).
Coordinates are pixels, x right, y down, edges at whole numbers (a pixel's centre is at +0.5). The reference is the
collection item's original (a gif's frame k with --frame).
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parent.parent


def original(ref):
    """the collection item's original file for 'arena-<id>' (or a path)"""
    p = Path(ref)
    if p.exists():
        return p
    rid = str(ref).replace("arena-", "")
    for item in (ROOT / "collection" / "arena").glob(f"*/{rid}*"):
        if item.is_dir() and (item.name == rid or item.name.startswith(rid + "-")):
            for f in sorted(item.glob("original.*")):
                return f
    raise SystemExit(f"boxes: no original for {ref} (looked in collection/arena/*/{rid}-*/original.*)")


def load(ref, frame=0):
    """RGB float 0..1 (sRGB-encoded, as the file holds it) and its luma"""
    im = Image.open(original(ref))
    if frame:
        im.seek(frame)
    rgb = np.asarray(im.convert("RGB"), np.float32) / 255
    return rgb, rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def crossings(profile, start, level=0.5):
    """sub-pixel positions where a 1D profile crosses `level` (pixel centres at start + i + 0.5)"""
    out = []
    for i in range(len(profile) - 1):
        a, b = float(profile[i]), float(profile[i + 1])
        if (a - level) * (b - level) < 0:
            out.append((round(start + i + 0.5 + (a - level) / (a - b), 2), "D" if b < a else "L"))
    return out


def coverage(g, dark):
    """ink coverage 0..1 of each pixel against the region's own paper and ink tones (5th / 95th percentiles)"""
    lo, hi = float(np.percentile(g, 2)), float(np.percentile(g, 98))
    if hi - lo < 0.04:
        return np.zeros_like(g)
    return np.clip((hi - g) / (hi - lo), 0, 1) if dark else np.clip((g - lo) / (hi - lo), 0, 1)


def ink_box(cov, x0, y0):
    """the sub-pixel box of a coverage patch whose top-left pixel is at (x0, y0): edge pixels count by their coverage"""
    cols, rows = cov.max(axis=0), cov.max(axis=1)
    xs, ys = np.nonzero(cols > 0.02)[0], np.nonzero(rows > 0.02)[0]
    if not len(xs) or not len(ys):
        return None
    return [round(x0 + xs[0] + 1 - float(cols[xs[0]]), 2), round(y0 + ys[0] + 1 - float(rows[ys[0]]), 2),
            round(x0 + xs[-1] + float(cols[xs[-1]]), 2), round(y0 + ys[-1] + float(rows[ys[-1]]), 2)]


def boxes(g, region=None, dark=None, min_px=4):
    """the marks in a region: [{box, px}] in reading order; dark=None takes the rarer tone"""
    h, w = g.shape
    x0, y0, x1, y1 = region or (0, 0, w, h)
    sub = g[y0:y1, x0:x1]
    if dark is None:
        dark = (sub < 0.5).mean() < 0.5
    cov = coverage(sub, dark)
    lab, n = ndi.label(cov > 0.5, structure=np.ones((3, 3), bool))
    out = []
    for k, sl in enumerate(ndi.find_objects(lab), start=1):
        if sl is None:
            continue
        px = int((lab[sl] == k).sum())
        if px < min_px:
            continue
        ys, xs = sl
        a, b = max(ys.start - 1, 0), min(ys.stop + 1, sub.shape[0])
        c, d = max(xs.start - 1, 0), min(xs.stop + 1, sub.shape[1])
        patch = np.where(np.isin(lab[a:b, c:d], (0, k)), cov[a:b, c:d], 0)
        bx = ink_box(patch, x0 + c, y0 + a)
        if bx:
            out.append({"box": bx, "px": px})
    out.sort(key=lambda m: (round(m["box"][1] / 8), m["box"][0]))
    return out


def colours(rgb, region=None, top=8):
    h, w, _ = rgb.shape
    x0, y0, x1, y1 = region or (0, 0, w, h)
    q = np.round(rgb[y0:y1, x0:x1] * 255).astype(np.int32).reshape(-1, 3)
    vals, counts = np.unique(q, axis=0, return_counts=True)
    order = np.argsort(-counts)[:top]
    total = counts.sum()
    return [{"hex": "#%02x%02x%02x" % tuple(vals[k]), "share": round(float(counts[k] / total), 4)} for k in order]


def main(argv):
    if len(argv) < 2:
        raise SystemExit(__doc__)
    opt = lambda name, dflt=None: argv[argv.index("--" + name) + 1] if "--" + name in argv else dflt
    ref, what = argv[0], argv[1]
    frame = int(opt("frame", 0))
    nums = [a for a in argv[2:] if not a.startswith("--") and a not in (opt("frame"), opt("min"), opt("level"))]
    rgb, g = load(ref, frame)
    if what == "boxes":
        region = tuple(int(float(v)) for v in nums[:4]) if len(nums) >= 4 else None
        dark = True if "--dark" in argv else False if "--light" in argv else None
        for m in boxes(g, region, dark, int(opt("min", 4))):
            b = m["box"]
            print(f"[{b[0]}, {b[1]}, {b[2]}, {b[3]}]  {b[2] - b[0]:.2f} x {b[3] - b[1]:.2f} px  ({m['px']} px)")
    elif what == "line":
        kind, pos, a, b = nums[0], int(float(nums[1])), int(float(nums[2])), int(float(nums[3]))
        prof = g[pos, a:b] if kind == "h" else g[a:b, pos]
        print(" ".join(f"{p}{d}" for p, d in crossings(prof, a, float(opt("level", 0.5)))))
    elif what == "colours":
        region = tuple(int(float(v)) for v in nums[:4]) if len(nums) >= 4 else None
        print(json.dumps(colours(rgb, region), indent=1))
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    main(sys.argv[1:])
