"""Thumbnails for the app (tools/app.mjs calls this): one small JPEG per piece and per code version,
and a five-colour palette for each code version, so its card can carry swatches like the authentic ones.

  python -P -E tools/app_thumbs.py app/thumbs/.jobs.json

The jobs file: {"jobs": [{"src": path, "dst": path, "gif_middle": bool, "palette": bool}], "palettes": path}.
A gif is read at its middle frame (gif_middle), a png or jpg as it is. A destination newer than its source is kept.
Prints one line: made N · kept N · failed N.
"""
import json
import os
import sys

from PIL import Image

BOX = (640, 480)          # twice the card's picture (300 x 230 in the sheets), so it stays crisp
BG = (18, 18, 18)         # the card colour, under anything transparent
PALETTE = getattr(Image, "Palette", Image).ADAPTIVE
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS


def load(src, gif_middle):
    im = Image.open(src)
    if gif_middle and getattr(im, "n_frames", 1) > 1:
        im.seek(im.n_frames // 2)
    im = im.convert("RGBA")
    flat = Image.new("RGBA", im.size, BG + (255,))
    flat.alpha_composite(im)
    im = flat.convert("RGB")
    im.thumbnail(BOX, LANCZOS)
    return im


def palette(im, n=5):
    small = im.copy()
    small.thumbnail((96, 96))
    q = small.convert("P", palette=PALETTE, colors=n)
    pal = q.getpalette()[: n * 3]
    counts = sorted(((c, i) for i, c in enumerate(q.histogram()[:n]) if c), reverse=True)
    return ["#%02x%02x%02x" % tuple(pal[i * 3:i * 3 + 3]) for _, i in counts]


def main(path):
    spec = json.load(open(path, encoding="utf-8"))
    palettes, made, kept, failed = {}, 0, 0, 0
    for job in spec["jobs"]:
        src, dst = job["src"], job["dst"]
        if not os.path.exists(src):
            failed += 1
            continue
        fresh = os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src)
        try:
            if fresh and not job.get("palette"):
                kept += 1
                continue
            im = load(dst if fresh else src, False if fresh else job.get("gif_middle", False))
            if not fresh:
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                im.save(dst, "JPEG", quality=86, optimize=True)
                made += 1
            else:
                kept += 1
            if job.get("palette"):
                palettes[os.path.basename(dst)] = palette(im)
        except Exception as ex:  # one bad file must not stop the sheet
            failed += 1
            print(f"  failed {src}: {ex}", file=sys.stderr)
    if spec.get("palettes"):
        json.dump(palettes, open(spec["palettes"], "w", encoding="utf-8"), indent=0)
    print(f"thumbs: made {made} · kept {kept} · failed {failed}")


if __name__ == "__main__":
    main(sys.argv[1])
