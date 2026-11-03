"""Put a render next to its reference and measure how close it is.

  python tools/compare.py sketches/line-geometry/406-dot-swirl

Reads piece.json ("ref": manifest id) and <sketch>/renders/frame_*.png. Writes into renders/:
  compare.png   reference frames over ours, time-averaged images, radial profiles, the numbers
  compare.gif   reference | ours, animated side by side
  metrics.json
The numbers are a guide for spotting what's off (too dense, too fast, wrong grain size);
the eye decides.
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent


def font(n):
    for f in ("C:/Windows/Fonts/consola.ttf", "/System/Library/Fonts/Menlo.ttc", "DejaVuSansMono.ttf"):
        try:
            return ImageFont.truetype(f, n)
        except OSError:
            pass
    return ImageFont.load_default()


def ref_entry(ref_id):
    m = json.loads((ROOT / "collection" / "manifest.json").read_text(encoding="utf-8"))
    for e in m["items"]:
        if e["id"] == ref_id:
            return e
    sys.exit(f"{ref_id} not in manifest")


def gif_frames(path):
    im = Image.open(path)
    frames, durs = [], []
    for k in range(getattr(im, "n_frames", 1)):
        im.seek(k)
        frames.append(im.convert("RGB"))
        durs.append(im.info.get("duration") or 100)  # browsers play 0 as ~100 ms
    return frames, durs


def gray(im):
    return np.asarray(im.convert("L"), np.float32) / 255


def spectral_scale(a):
    # where the texture's energy sits: 0 = broad shapes, 1 = pixel-fine
    f = np.abs(np.fft.fftshift(np.fft.fft2(a - a.mean()))) ** 2
    h, w = a.shape
    y, x = np.indices(f.shape)
    r = np.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2))
    m = r <= 1
    return float((f[m] * r[m]).sum() / (f[m].sum() + 1e-9))


def radial_profile(a, bins=40):
    h, w = a.shape
    y, x = np.indices(a.shape)
    r = np.hypot(x - w / 2, y - h / 2) / (min(w, h) / 2)
    idx = np.clip((r * bins / 1.42).astype(int), 0, bins - 1)
    s = np.bincount(idx.ravel(), a.ravel(), bins)
    c = np.bincount(idx.ravel(), None, bins)
    return s / np.maximum(c, 1)


def palette(im, n=5):
    q = im.convert("RGB").resize((96, 96)).quantize(n)
    pal = np.array(q.getpalette()[:n * 3], np.float32).reshape(-1, 3) / 255
    counts = np.bincount(np.asarray(q).ravel(), minlength=n)
    return pal[np.argsort(-counts)]


def corr(a, b):
    a, b = a.ravel() - a.mean(), b.ravel() - b.mean()
    d = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d > 1e-9 else 1.0


def stats(frames):
    g = [gray(f) for f in frames]
    s = {
        "ink": float(np.mean([a.mean() for a in g])),
        "cover": float(np.mean([(a > 0.5).mean() for a in g])),
        "detail": float(np.mean([np.abs(np.diff(a, axis=0)).mean() + np.abs(np.diff(a, axis=1)).mean() for a in g])),
        "scale": float(np.mean([spectral_scale(a) for a in g])),
        "motion": float(np.mean([np.abs(g[i] - g[i - 1]).mean() for i in range(len(g))])) if len(g) > 1 else 0.0,
    }
    mean = np.mean(g, axis=0)
    return s, mean, radial_profile(mean)


def sim(a, b):
    return 1 - abs(a - b) / max(abs(a), abs(b), 1e-6)


def main():
    sketch = Path(sys.argv[1]).resolve()
    piece = json.loads((sketch / "piece.json").read_text(encoding="utf-8"))
    e = ref_entry(piece["ref"])
    ref_frames, durs = gif_frames(ROOT / e["dir"] / e["file"])
    size = ref_frames[0].size
    rd = sketch / "renders"
    ours = [Image.open(p).convert("RGB").resize(size, Image.LANCZOS) for p in sorted(rd.glob("frame_*.png"))]
    if not ours:
        sys.exit("no renders: run tools/capture.py first")

    rs, rmean, rprof = stats(ref_frames)
    os_, omean, oprof = stats(ours)
    pr, po = palette(ref_frames[len(ref_frames) // 2]), palette(ours[len(ours) // 2])
    pal_d = float(np.mean([np.min(np.linalg.norm(po - c, axis=1)) for c in pr]))
    m = {k: {"ref": rs[k], "ours": os_[k], "sim": sim(rs[k], os_[k])} for k in rs}
    m["radial"] = {"sim": max(0.0, corr(rprof, oprof))}
    m["layout"] = {"sim": max(0.0, corr(np.asarray(Image.fromarray((rmean * 255).astype(np.uint8)).resize((24, 24))),
                                          np.asarray(Image.fromarray((omean * 255).astype(np.uint8)).resize((24, 24)))))}
    m["palette"] = {"dist": pal_d, "sim": max(0.0, 1 - pal_d / 0.5)}
    if len(ref_frames) == 1:
        m.pop("motion")
    overall = float(np.mean([v["sim"] for v in m.values()]))
    (rd / "metrics.json").write_text(json.dumps({"overall": overall, **m}, indent=2))

    # --- compare.png ---
    z = max(1, round(260 / size[1]))
    tw, th = size[0] * z, size[1] * z
    pick = lambda fr: [fr[round(i * (len(fr) - 1) / 5)] for i in range(6)] if len(fr) > 1 else fr
    rows = [("REFERENCE", pick(ref_frames)), ("OURS", pick(ours))]
    pad, lab = 14, 110
    W = lab + 6 * (tw + pad) + pad
    H = 60 + 2 * (th + pad) + th + 2 * pad + 40 + 22 * (len(m) + 2)
    sheet = Image.new("RGB", (W, H), "#0b0b0b")
    d = ImageDraw.Draw(sheet)
    fH, fS = font(18), font(14)
    d.text((pad, 18), f"{sketch.name}  vs  {e['title'][:60]}   overall {overall:.2f}", font=fH, fill="#7dff8a")
    y = 60
    for name, fr in rows:
        d.text((pad, y + 6), name, font=fS, fill="#9a9a9a")
        for i, f in enumerate(fr):
            sheet.paste(f.resize((tw, th), Image.NEAREST), (lab + pad + i * (tw + pad), y))
        y += th + pad
    # averages + radial profiles
    d.text((pad, y + 6), "AVERAGE", font=fS, fill="#9a9a9a")
    for i, a in enumerate((rmean, omean)):
        sheet.paste(Image.fromarray((a * 255).astype(np.uint8)).convert("RGB").resize((tw, th), Image.NEAREST),
                    (lab + pad + i * (tw + pad), y))
    px, pw = lab + pad + 2 * (tw + pad), 3 * tw
    d.rectangle([px, y, px + pw, y + th], outline="#333")
    top = max(rprof.max(), oprof.max(), 1e-6)
    for prof, col in ((rprof, "#9a9a9a"), (oprof, "#7dff8a")):
        pts = [(px + i * pw / (len(prof) - 1), y + th - prof[i] / top * (th - 10)) for i in range(len(prof))]
        d.line(pts, fill=col, width=2)
    d.text((px + 6, y + 4), "radial profile: grey ref, green ours", font=fS, fill="#9a9a9a")
    y += th + 2 * pad
    d.text((pad, y), f"{'metric':<10}{'ref':>10}{'ours':>10}{'sim':>8}", font=fS, fill="#9a9a9a")
    y += 22
    for k, v in m.items():
        line = f"{k:<10}{v.get('ref', float('nan')):>10.4f}{v.get('ours', float('nan')):>10.4f}{v['sim']:>8.2f}"
        d.text((pad, y), line, font=fS, fill="#f0f0f0")
        y += 22
    sheet.save(rd / "compare.png")

    # --- compare.gif: reference | ours ---
    n = max(len(ref_frames), len(ours))
    frames = []
    for i in range(n):
        f = Image.new("RGB", (2 * tw + pad, th), "#0b0b0b")
        f.paste(ref_frames[i % len(ref_frames)].resize((tw, th), Image.NEAREST), (0, 0))
        f.paste(ours[i % len(ours)].resize((tw, th), Image.NEAREST), (tw + pad, 0))
        frames.append(f)
    frames[0].save(rd / "compare.gif", save_all=True, append_images=frames[1:],
                   duration=int(np.median(durs)), loop=0)
    print(json.dumps({k: round(v["sim"], 3) for k, v in m.items()} | {"overall": round(overall, 3)}))


if __name__ == "__main__":
    main()
