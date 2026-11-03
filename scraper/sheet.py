"""Render review sheets (dark cards with image, tags and palette) from the manifest.

Usage:
  python scraper/sheet.py                    one sheet per Are.na channel + a sampler across all of them
  python scraper/sheet.py <channel-slug>     just that channel
  python scraper/sheet.py --sampler 3        sampler only, N pieces per channel
  python scraper/sheet.py --families         one sheet per family + the calibration sheet (a row per family)
Saves to collection/_sheets/
"""
import argparse, random, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import store

GREEN, GREY, WHITE, BG, CARD, LINE = "#7dff8a", "#9a9a9a", "#f0f0f0", "#0b0b0b", "#121212", "#3a3a3a"
CW, IH, PAD, COLS = 300, 230, 18, 4
CH = IH + 120


def font(size):
    for f in ("C:/Windows/Fonts/consola.ttf", "/System/Library/Fonts/Menlo.ttc", "DejaVuSansMono.ttf"):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def thumb(e):
    folder = store.ROOT / e["dir"]
    src = None
    if e.get("frames"):
        fr = sorted((folder / "frames").glob("*.png"))
        src = fr[len(fr) // 2] if fr else None
    src = src or folder / (e.get("file") or e.get("preview") or "-")
    try:
        im = Image.open(src)
        im.seek(0)
        im = im.convert("RGB")
        im.thumbnail((CW - 16, IH - 16))
        return im
    except Exception:
        return None


def render(items, heading, out, cols=None):
    cols = cols or COLS
    fH, fT, fS = font(17), font(15), font(12)
    rows = (len(items) + cols - 1) // cols
    img = Image.new("RGB", (PAD + cols * (CW + PAD), 70 + rows * (CH + PAD)), BG)
    d = ImageDraw.Draw(img)
    d.text((PAD, 22), heading, font=fH, fill=GREEN)
    for n, e in enumerate(items):
        x, y = PAD + (n % cols) * (CW + PAD), 70 + (n // cols) * (CH + PAD)
        d.rectangle([x, y, x + CW, y + CH], outline=LINE, fill=CARD)
        t = thumb(e)
        if t:
            img.paste(t, (x + (CW - t.width) // 2, y + 8 + (IH - 16 - t.height) // 2))
        ty = y + IH + 4
        role = e.get("calibration")
        d.text((x + 10, ty), (e["title"] or "Untitled")[:24 if isinstance(role, str) else 32], font=fT, fill=WHITE)
        d.text((x + 10, ty + 22), f"{(e['kind'] or '').upper()} · {(e.get('family') or e['channels'][0])[:24].upper()}",
               font=fS, fill=GREY)
        if isinstance(role, str):
            d.text((x + CW - 10, ty + 2), role.upper(), font=fS, fill=GREEN, anchor="ra")
        d.text((x + 10, ty + 40), " ".join(t.upper() for t in e["tags"][1:4]), font=fS, fill=GREY)
        for i, c in enumerate(e["palette"]):
            d.rectangle([x + 10 + i * 30, ty + 62, x + 36 + i * 30, ty + 80], fill=c, outline="#444")
        d.text((x + 10, ty + 92), f"{e['source'].upper()} · {(e.get('provider') or 'are.na').upper()[:22]}", font=fS, fill=GREEN)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out)
    return out


def render_rows(rows, heading, out):
    """One labelled row per group: [(label, [items])]."""
    fH, fL = font(17), font(14)
    width = max(len(es) for _, es in rows)
    LW = 190  # label column
    sheet = Image.new("RGB", (LW + PAD + width * (CW + PAD), 70 + len(rows) * (CH + PAD)), BG)
    d = ImageDraw.Draw(sheet)
    d.text((PAD, 22), heading, font=fH, fill=GREEN)
    for r, (label, es) in enumerate(rows):
        y = 70 + r * (CH + PAD)
        d.text((PAD, y + 8), label.upper().replace("-", "-\n", 1), font=fL, fill=GREEN, spacing=6)
        strip = Path(out.parent / f".row{r}.png")
        render(es, "", strip, cols=len(es))
        row = Image.open(strip).crop((PAD, 70, PAD + len(es) * (CW + PAD), 70 + CH))
        sheet.paste(row, (LW + PAD, y))
        strip.unlink()
    sheet.save(out)
    return out


def main():
    store.console_utf8()
    ap = argparse.ArgumentParser()
    ap.add_argument("channel", nargs="?")
    ap.add_argument("--sampler", type=int, default=0, help="only the sampler, N per channel")
    ap.add_argument("--families", action="store_true", help="sheets by family + the calibration sheet")
    ap.add_argument("--collection")
    a = ap.parse_args()
    if a.collection:
        store.set_collection(a.collection)

    items = [e for e in store.load_manifest()["items"] if e.get("channels")]
    out = store.COLL / "_sheets"

    if a.families:
        by_fam = {}
        for e in items:
            by_fam.setdefault(e.get("family") or "untagged", []).append(e)
        for fam, es in sorted(by_fam.items(), key=lambda kv: -len(kv[1])):
            print(render(es, f"FAMILY · {fam.upper()}  ·  {len(es)} PIECES", out / "families" / f"{fam}.png"))
        order = {"trio": 0, "easy": 1, "medium": 2, "hard": 3}
        rows = [(fam, sorted((e for e in es if e.get("calibration")), key=lambda e: order.get(e["calibration"], 9)))
                for fam, es in by_fam.items()]
        rows = [r for r in rows if r[1]]
        print(render_rows(rows, f"CALIBRATION SET  ·  {sum(len(r[1]) for r in rows)} PIECES  ·  "
                                f"{len(rows)} FAMILIES", out / "_calibration.png"))
        return

    by_ch = {}
    for e in items:
        by_ch.setdefault(e["channels"][0], []).append(e)

    if a.channel:
        by_ch = {a.channel: by_ch.get(a.channel, [])}
    if not a.sampler:
        for ch, es in by_ch.items():
            print(render(es, f"{ch.upper()}  ·  {len(es)} BLOCKS", out / f"{ch}.png"))
    if not a.channel:
        n = a.sampler or 2
        rnd = random.Random(7)
        pick = [e for es in by_ch.values() for e in rnd.sample(es, min(n, len(es)))]
        print(render(pick, f"SAMPLER  ·  {n} PER CHANNEL  ·  {len(by_ch)} CHANNELS  ·  {len(items)} BLOCKS",
                     out / "_sampler.png"))


if __name__ == "__main__":
    main()
