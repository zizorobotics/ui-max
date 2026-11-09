"""Put a render next to its reference and measure how close it is.

  python tools/compare.py sketches/line-geometry/406-dot-swirl
  python tools/compare.py sketches/demo/mine --ref arena-177496      # or --ref path/to/image.png

Reads piece.json ("ref": a manifest id, or an image path relative to the sketch) and
<sketch>/renders/frame_*.png (frame_030.png = frame 30). Writes into renders/:
  compare.png   reference frames over ours, time-averaged images, radial profiles, orientation roses,
                edge-hardness bars, palette swatches, the numbers and the deltas
  compare.gif   reference | ours, animated side by side
  metrics.json  {overall, weights, <metric>: {ref, ours, sim}, measures: {ref, ours}, deltas: [...]}
Prints the sims as one JSON line, then the deltas: what to change, in rule terms, most important first.
The numbers are a guide for spotting what's off (too dense, too fast, wrong grain size); the eye decides.
Render at the reference's size: ours is resized to it, which moves edge and stroke numbers.
"""
import json, re, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import metrics as M

ROOT = Path(__file__).resolve().parent.parent

# overall = the weighted mean of the sims present (a metric the reference does not have drops out: motion and
# spin for stills, strokes when the reference is not line-like, pixel when it has no pixel grid).
# The first eight are the original set (ink and cover lowered to 0.75: brightness and coverage alone used to
# decide the score); the new measures carry about half the total, `region` (where the picture differs: a shape
# error costs here and nowhere else) the most. radial counts in proportion to how centred the reference is (the
# largest of its radial / tangential / spiral shares, in full from 0.3) and layout to how much of a figure it has
# (spread of its 8 × 8 cell means over its pixel spread, from 0.2, in full at 0.5); metrics.json "weights" holds
# the weights used.
WEIGHTS = {"ink": 0.75, "cover": 0.75, "detail": 1, "scale": 1, "motion": 1, "radial": 1, "layout": 1, "palette": 1,
           "fg": 0.5, "edges": 1.5, "orientation": 1.5, "colour": 1, "strokes": 1, "grain": 1, "spin": 1, "pixel": 0.5,
           "region": 2.5}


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
    counts = np.bincount(np.asarray(q).ravel(), minlength=len(pal))[:len(pal)]   # a flat frame has one entry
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


def ratio_sim(a, b):
    if a is None or b is None or a <= 0 or b <= 0:
        return None
    return min(a, b) / max(a, b)


# ---------------------------------------------------------------- where the picture differs: a region map

ROWS3, COLS3 = ("top", "top", "top", "middle", "middle", "bottom", "bottom", "bottom"), ("left", "left", "left", "centre", "centre", "right", "right", "right")


def mean_rgb(frames):
    acc = np.zeros((frames[0].size[1], frames[0].size[0], 3), np.float64)
    for f in frames:
        acc += np.asarray(f, np.float32)
    return (acc / (255.0 * len(frames))).astype(np.float32)


def region_grid(ref_mean, our_mean, n=8, sub=2):
    """Per-region colour difference. Both sides averaged over time (so motion that matches cancels), area-averaged
    onto an (n·sub)² grid, OKLab ΔE per sub-cell, RMS over each cell's sub² sub-cells: an n × n map that sees a
    misplaced or misshapen form, and not grain or dots that land on other pixels.
      de      n × n ΔE (0.02 a just-visible change, 0.1 clear, 0.2+ a different shape or colour there)
      dL, dC  ours − ref mean lightness and chroma per cell (what to change there)"""
    k = n * sub

    def lab(a):
        ch = [M._resize_grey(a[..., i], (k, k)) for i in range(3)]
        return M.srgb_to_oklab(np.stack(ch, -1))

    lr, lo = lab(ref_mean), lab(our_mean)
    d2 = ((lr - lo) ** 2).sum(-1)
    blocks = lambda x: x.reshape(n, sub, n, sub).mean((1, 3))
    de = np.sqrt(blocks(d2))
    dL = blocks(lo[..., 0] - lr[..., 0])
    dC = blocks(np.hypot(lo[..., 1], lo[..., 2]) - np.hypot(lr[..., 1], lr[..., 2]))
    return de, dL, dC


def region_report(de, dL, dC):
    """the sim and the worst cells, named the way a bot reads a picture"""
    mean, p90 = float(de.mean()), float(np.percentile(de, 90))
    s = float(np.clip(1 - 0.5 * mean / 0.1 - 0.5 * p90 / 0.2, 0, 1))
    n = de.shape[0]
    flag = de >= max(0.1, 2.5 * float(np.median(de)))    # re-seeded grain or dots stay below this
    taken = np.zeros_like(flag)
    worst = []
    for _ in range(3):                                   # the worst cell, then the worst one not next to it, …
        cand = np.where(flag & ~taken, de, -1.0)
        r, c = np.unravel_index(int(np.argmax(cand)), cand.shape)
        if cand[r, c] < 0:
            break
        win = (slice(max(r - 1, 0), r + 2), slice(max(c - 1, 0), c + 2))
        near = np.argwhere(flag[win] & ~taken[win]) + [win[0].start, win[1].start]
        w = de[near[:, 0], near[:, 1]]
        l_ = float((dL[near[:, 0], near[:, 1]] * w).sum() / w.sum())
        c_ = float((dC[near[:, 0], near[:, 1]] * w).sum() / w.sum())
        taken[win] = True
        what = ("ours lighter" if l_ > 0 else "ours darker") if abs(l_) >= abs(c_) else ("ours more colourful" if c_ > 0 else "ours greyer")
        worst.append({"cell": [int(r), int(c)], "rows": [int(near[:, 0].min()), int(near[:, 0].max())],
                      "cols": [int(near[:, 1].min()), int(near[:, 1].max())], "where": f"{ROWS3[r]}-{COLS3[c]}" if n == 8 else f"r{r}c{c}",
                      "de": round(float(de[r, c]), 3), "cells": int(len(near)), "dL": round(l_, 3), "dC": round(c_, 3), "what": what})
    return {"grid": n, "de_mean": round(mean, 4), "de_p90": round(p90, 4), "sim": s, "worst": worst,
            "de": [[round(float(v), 3) for v in row] for row in de]}


def draw_regions(sheet, d, x, y, w, h, de, base, fS):
    """the region map: the reference average, dimmed, under an n × n heat grid (black 0 … yellow 0.1 … red 0.2+)"""
    sheet.paste(Image.fromarray((base * 160).astype(np.uint8)).convert("RGB").resize((w, h), Image.BILINEAR), (x, y))
    n = de.shape[0]
    cw, chh = w / n, h / n
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for r in range(n):
        for c in range(n):
            v = float(np.clip(de[r, c] / 0.2, 0, 1))
            col = (255, int(255 * min(1, 2 * (1 - v))), 0, int(40 + 170 * v)) if v > 0.1 else (0, 0, 0, 0)
            od.rectangle([c * cw, r * chh, (c + 1) * cw - 1, (r + 1) * chh - 1], fill=col, outline=(60, 60, 60, 255))
            if cw >= 30 and de[r, c] >= 0.03:
                od.text((c * cw + 3, r * chh + 3), f"{de[r, c]:.2f}"[1:], fill=(255, 255, 255, 255), font=fS)
    sheet.paste(overlay, (x, y), overlay)
    d.text((x + 4, y + 4), "ΔE by region", font=fS, fill="#ffffff")


# ---------------------------------------------------------------- the new measures, per side

def pick(frames, k):
    return [frames[round(i * (len(frames) - 1) / (k - 1))] for i in range(k)] if len(frames) >= k > 1 else frames[:k]


def consecutive_run(indices, n=24):
    """the longest run of evenly spaced frame indices with the smallest gap: (positions, gap)"""
    if len(indices) < 2:
        return list(range(len(indices))), 1
    gaps = np.diff(indices)
    gap = int(gaps.min()) if gaps.size else 1
    best, cur = [0], [0]
    for i, d in enumerate(gaps):
        cur = cur + [i + 1] if d == gap else [i + 1]
        if len(cur) > len(best):
            best = cur
    return best[:n], max(gap, 1)


def spin(g, cx, cy, step):
    """rotation per source frame: lag-1 median, refined over lag 4 when slow (the polar method resolves 0.5°)"""
    if len(g) < 2:
        return None, []
    pairs = M.motion_pairs(g, cx, cy)
    rots = [p["rot_deg"] for p in pairs if p["rot_deg"] is not None]
    r1 = float(np.median(rots)) if rots else 0.0
    if abs(r1) < 2 and len(g) >= 6:
        r4 = [p["rot_deg"] for p in M.motion_pairs(g[::4], cx, cy) if p["rot_deg"] is not None]
        if r4 and abs(np.median(r4)) >= 0.5:
            return float(np.median(r4)) / (4 * step), pairs
    return r1 / step, pairs


def measure_side(frames, indices, centre, thr, ink_dark, levels=None):
    """every metrics.py measure of one side (3 frames spread over it, 1 above 1.5 Mpx) plus foreground share and
    motion; `levels` = the reference's paper and ink tones for the stroke widths"""
    arrs = [np.asarray(f, np.float32) / 255 for f in frames]
    k = 3 if arrs[0].shape[0] * arrs[0].shape[1] <= 1.5e6 else 1
    out = M.measure(pick(arrs, k) if k > 1 else [arrs[len(arrs) // 2]], centre=centre, levels=levels)
    g_all = [M.grey(a) for a in arrs]
    out["fg"] = float(np.mean([((a < thr) if ink_dark else (a >= thr)).mean() for a in g_all]))
    if len(arrs) > 1:
        run, gap = consecutive_run(indices)
        h, w = g_all[0].shape
        f = max(h, w) / 512 if max(h, w) > 512 else 1.0        # motion on ≤ 512 px frames; shifts scaled back
        size = (max(8, round(w / f)), max(8, round(h / f)))
        g = [M._resize_grey(g_all[i], size) if f > 1 else g_all[i] for i in run]
        cx, cy = centre[0] / f, centre[1] / f
        rot, pairs = spin(g, cx, cy, gap)
        mt = M.motion_type(g, pairs, cx, cy, step=gap) if len(g) > 1 else {"label": "still"}
        mt["rot_deg_per_frame"] = M._r(rot, 2)
        if f > 1 and mt.get("shift_px_per_frame"):
            mt["shift_px_per_frame"] = [M._r(v * f, 2) for v in mt["shift_px_per_frame"]]
            mt["flow_px"] = M._r((mt.get("flow_px") or 0) * f, 2)
        mt["frame_gap"] = gap
        out["motion_type"] = mt
    else:
        out["motion_type"] = {"label": "still"}
    return out


def new_sims(R, O):
    """sims of the new measures (None = not applicable) and the scalar shown per side in the table"""
    out = {}
    out["fg"] = (R["fg"], O["fg"], sim(R["fg"], O["fg"]))
    er, eo = R["edges"], O["edges"]
    if er.get("hardness") is not None and eo.get("hardness") is not None:
        ws = ratio_sim(er["width_px"], eo["width_px"]) or 0.0
        out["edges"] = (er["hardness"], eo["hardness"], 0.5 * (1 - abs(er["hardness"] - eo["hardness"])) + 0.5 * ws)
    orr, oo = R["orientation"], O["orientation"]
    if orr.get("rose") and oo.get("rose"):
        a, b = np.array(orr["rose"]), np.array(oo["rose"])
        sm = lambda r: (np.roll(r, 1) + 2 * r + np.roll(r, -1)) / 4
        hi = float(np.minimum(sm(a), sm(b)).sum())
        dl = abs(orr["linearity"] - oo["linearity"])
        dr = max(abs((orr[k] or 0) - (oo[k] or 0)) for k in ("radial", "tangential", "spiral"))
        out["orientation"] = (orr["linearity"], oo["linearity"], 0.5 * hi + 0.25 * (1 - dl) + 0.25 * (1 - min(dr, 1)))
    pr, po = R["palette_stats"], O["palette_stats"]
    cs = ratio_sim(max(pr["count"], 1), max(po["count"], 1))
    cr, co = pr["chroma_mean"], po["chroma_mean"]
    chs = 1 - abs(cr - co) / max(cr, co, 0.03)
    out["colour"] = (pr["count"], po["count"], 0.35 * cs + 0.45 * chs + 0.2 * (pr["label"] == po["label"]))
    sr, so = R["strokes"], O["strokes"]
    if (sr.get("line_likeness") or 0) >= 0.4 and sr.get("width") and so.get("width"):
        wsim = ratio_sim(sr["width"]["median"], so["width"]["median"]) or 0.0
        st = abs((sr["curvature"]["straight_share"] or 0) - (so["curvature"]["straight_share"] or 0))
        ds = ratio_sim(sr.get("density"), so.get("density")) or 0.0
        out["strokes"] = (sr["width"]["median"], so["width"]["median"], 0.5 * wsim + 0.25 * (1 - st) + 0.25 * ds)
    gr, go = R["grain"], O["grain"]
    if gr.get("amplitude") is not None and go.get("amplitude") is not None:
        a, b = gr["amplitude"], go["amplitude"]
        out["grain"] = (a, b, 1 - abs(a - b) / max(a, b, 0.01))
    mr, mo = R["motion_type"], O["motion_type"]
    rr, ro = mr.get("rot_deg_per_frame"), mo.get("rot_deg_per_frame")
    if rr is not None and abs(rr) >= 0.3:
        ro = ro or 0.0
        out["spin"] = (rr, ro, max(0.0, 1 - abs(rr - ro) / max(abs(rr), abs(ro))) if rr * ro > 0 else 0.0)
    kr, ko = R["pixel_grid"]["size"], O["pixel_grid"]["size"]
    if kr >= 2:
        out["pixel"] = (kr, ko, 1.0 if kr == ko else min(kr, ko) / max(kr, ko) * 0.5)
    return out


# ---------------------------------------------------------------- deltas in rule terms

MOTION_ADVICE = {"rotate": "spin the whole", "translate": "scroll / translate", "pulse": "breathe: an lfo on size or level",
                 "flicker": "re-seed or glitch per frame", "flow": "advect along a field (curl, flowField)", "still": "hold still"}


def deltas(R, O, ctx):
    """what to change, as short imperative lines, most important first"""
    out = []
    add = lambda bad, text: out.append((bad, text))
    if ctx.get("flat_ours"):
        add(9.0, f"your render is one colour ({ctx['flat_ours']}): nothing drawn; check the capture (black or blank frames, a "
                 "paused clock, the wrong canvas) before tuning anything")
    fr, fo = R["fg"], O["fg"]
    lines = (R["strokes"].get("line_likeness") or 0) >= 0.5
    er, eo = R["edges"], O["edges"]
    softer = er.get("hardness") is not None and eo.get("hardness") is not None and eo["hardness"] < er["hardness"] - 0.12
    sr, so = R["strokes"], O["strokes"]
    kw = so["width"]["median"] / max(sr["width"]["median"], 1e-6) if lines and sr.get("width") and so.get("width") else None
    width_off = kw is not None and not 0.87 <= kw <= 1.15
    if fr > 0.002 and fo > 0.0005:
        k = fo / fr
        if not 0.87 <= k <= 1.15:
            if lines and width_off:
                fix = "set the stroke width first (see strokes), then the number / length of strokes"
            elif lines:
                fix = f"{'fewer or shorter' if k > 1 else 'more or longer'} strokes (count ×{1 / k:.2f})"
            else:
                fix = f"particle size ×{1 / np.sqrt(k):.2f} or emitter rate ×{1 / k:.2f}"
            add(abs(np.log(k)), f"ink {fo:.3f} vs ref {fr:.3f}: {k:.2f}× {'too much' if k > 1 else 'the'} ink → {fix}")
    elif fr > 0.002:
        side = "darker" if ctx["ink_dark"] else "brighter"
        add(2.0, f"ink 0 vs ref {fr:.3f}: nothing of ours is as {side.replace('er', '')} as the ref's ink (luma threshold {ctx['thr']:.2f})"
                 f" → {side} ink or more contrast; check the ink and paper colours")
    rr = R["motion_type"].get("rot_deg_per_frame")
    ro = O["motion_type"].get("rot_deg_per_frame")
    if rr is not None and (abs(rr) >= 0.3 or abs(ro or 0) >= 0.3):
        ro = ro or 0.0
        if abs(rr) < 0.3:
            add(1.5, f"rot {ro:+.2f}°/frame, ref does not spin ({rr:+.2f}°) → remove the rotation")
        elif abs(ro) < 0.05:
            add(1.5, f"rot 0°/frame vs ref {rr:+.2f}° → add rotation {rr:+.2f}°/frame (spin)")
        elif rr * ro < 0:
            add(1.5, f"rot {ro:+.2f}°/frame vs ref {rr:+.2f}° → spin the other way (×{rr / ro:.2f})")
        elif not 0.9 <= rr / ro <= 1.1:
            add(abs(np.log(abs(rr / ro))), f"rot {ro:+.2f}°/frame vs {rr:+.2f}° → spin ×{rr / ro:.2f}")
    lr, lo = R["motion_type"]["label"], O["motion_type"]["label"]
    if ctx["animated"] and lr != lo and not (lr == "rotate" and "rot" in " ".join(t for _, t in out)):
        add(1.0, f"ref motion {lr}, ours {lo} → {MOTION_ADVICE.get(lr, lr)}")
    if er.get("hardness") is not None and eo.get("hardness") is not None:
        hr, ho = er["hardness"], eo["hardness"]
        if ho < hr - 0.12:
            add(1.5 * (hr - ho) / 0.3, f"ours softer ({ho:.2f} vs {hr:.2f}, edges {eo['width_px']:.1f} vs {er['width_px']:.1f} px) → less blur/bloom"
                + (", threshold or onebit" if hr >= 0.75 else ""))
        elif ho > hr + 0.12:
            add(1.5 * (ho - hr) / 0.3, f"ours harder ({ho:.2f} vs {hr:.2f}, edges {eo['width_px']:.1f} vs {er['width_px']:.1f} px) → soften: "
                f"post.blur radius ~{max(er['blur_px'] / 1.64, 0.5):.1f}" + (" or bloom" if ctx["dark"] else ""))
    gr, go = R["grain"].get("amplitude"), O["grain"].get("amplitude")
    if gr is not None and go is not None and max(gr, go) >= 0.01 and abs(gr - go) >= 0.008:
        if go < 0.75 * gr:
            add(abs(np.log((go + 0.003) / (gr + 0.003))), f"grain {go:.3f} vs {gr:.3f} → raise post.silver amount (×{gr / max(go, 0.003):.1f}) or dither")
        elif go > 1.33 * gr:
            add(abs(np.log((go + 0.003) / (gr + 0.003))), f"grain {go:.3f} vs {gr:.3f} → lower post.silver amount (×{gr / go:.2f}) or less noise")
        sr_, so_ = R["grain"].get("size_px"), O["grain"].get("size_px")
        if min(gr, go) >= 0.02 and sr_ and so_ and not 0.7 <= so_ / sr_ <= 1.4:
            add(0.6, f"grain size {so_:.1f} px vs {sr_:.1f} → post.silver size ×{sr_ / so_:.1f}")
    pr, po = R["palette_stats"], O["palette_stats"]
    nr, no = pr["count"], po["count"]
    if pr["label"] == "1-bit" and no > 2:
        add(1.2, f"{no} colours vs 2 → posterize 2 / onebit")
    elif no > 1.5 * nr + 1:
        add(0.8, f"{no} colours vs {nr} → posterize {nr} or a fixed palette")
    elif nr > 1.5 * no + 1:
        add(0.8, f"{no} colours vs {nr} → more colours: colorRamp / a palette of {nr}")
    cr, co = pr["chroma_mean"], po["chroma_mean"]
    if max(cr, co) >= 0.02:
        if co < 0.005:
            add(1.0, f"ours grey, ref chroma {cr:.3f} → colour it (grade, tint, palette {', '.join(c['hex'] for c in pr['colours'][:3])})")
        elif cr < 0.005:
            add(1.0, f"ours coloured (chroma {co:.3f}), ref grey → grade saturation 0")
        elif not 0.8 <= cr / co <= 1.25:
            add(abs(np.log(cr / co)), f"saturation ×{cr / co:.2f} → grade saturation {cr / co:.2f}")
    if lines and sr.get("width") and so.get("width"):
        wr, wo = sr["width"]["median"], so["width"]["median"]
        k = kw
        if width_off:
            add(1.2 * abs(np.log(k)) / 0.3, f"strokes {k:.2f}× {'thicker' if k > 1 else 'thinner'} ({wo:.1f} vs {wr:.1f} px) → width ×{1 / k:.2f}"
                + (" (ours is softer too, and blur widens lines: fix the softness first)" if softer and k > 1 else ""))
        s_r, s_o = sr["curvature"]["straight_share"] or 0, so["curvature"]["straight_share"] or 0
        if s_r - s_o >= 0.15:
            add(0.8, f"ref straighter (straight {s_r:.2f} vs {s_o:.2f}) → lower tremor / curl")
        elif s_o - s_r >= 0.15:
            add(0.8, f"ref curvier (straight {s_r:.2f} vs {s_o:.2f}) → more tremor, bend the paths")
        w_r, w_o = sr["curvature"].get("wobble"), so["curvature"].get("wobble")
        if w_r is not None and w_r >= 0.5 and (w_o is None or w_o < 0.35):
            add(0.6, f"ref lines wobble ({w_r:.2f}), ours smooth → add tremor")
        elif w_o is not None and w_o >= 0.5 and (w_r is None or w_r < 0.35):
            add(0.6, f"ours wobble ({w_o:.2f}), ref smooth → less tremor")
        dr, do = sr.get("density"), so.get("density")
        if dr and do and not 0.8 <= do / dr <= 1.25:
            add(0.7 * abs(np.log(do / dr)) / 0.3, f"line density {do:.1f} vs {dr:.1f} per 1000 px² → {'fewer' if do > dr else 'more'} strokes (×{dr / do:.2f})")
    orr, oo = R["orientation"], O["orientation"]
    if orr.get("linearity") is not None and oo.get("linearity") is not None:
        lr_, lo_ = orr["linearity"], oo["linearity"]
        par_r, par_o = orr["parallel"], oo["parallel"]
        if par_r >= 0.5 and lr_ >= 0.6 and lo_ < 0.45:
            add(1.2, f"ref linear at {orr['angle'] or 0:.0f}°, ours swirls (linearity {lo_:.2f}) → parallel line process instead of curl")
        elif par_r >= 0.5 and par_o >= 0.5 and orr.get("angle") is not None and oo.get("angle") is not None:
            d = (orr["angle"] - oo["angle"] + 90) % 180 - 90
            if abs(d) >= 10:
                add(abs(d) / 30, f"ref lines at {orr['angle']:.0f}°, ours at {oo['angle']:.0f}° → rotate the field by {d:+.0f}°")
        elif lr_ < 0.4 and lo_ >= 0.65 and orr["coherence"] >= 0.3:
            add(1.0, f"ref swirls (linearity {lr_:.2f}), ours straight ({lo_:.2f}) → curl / flow field instead of straight lines")
        elif par_r >= 0.5 and par_o < 0.3:
            add(0.8, f"ref parallel ({par_r:.2f}) at {orr['angle'] or 0:.0f}°, ours scattered ({par_o:.2f}) → align: hatch, line field")
        for key, what, fix in (("radial", "radial (spokes)", "draw / emit along radii"), ("tangential", "concentric (rings)", "ring / orbit process"),):
            a, b = orr.get(key) or 0, oo.get(key) or 0
            if a >= 0.35 and b < a - 0.2:
                c = orr.get("centre") or [0, 0]
                add(1.0, f"ref {what} {a:.2f}, ours {b:.2f} → {fix} about ({c[0]:.0f}, {c[1]:.0f})")
            elif b >= 0.35 and a < b - 0.2:
                add(0.8, f"ours {what} {b:.2f}, ref {a:.2f} → less {key} structure")
        sp_r, sp_o = orr.get("spiral") or 0, oo.get("spiral") or 0
        if abs(sp_r) >= 0.3 and (abs(sp_o) < 0.15 or sp_r * sp_o < 0):
            turn = "counter-clockwise" if sp_r > 0 else "clockwise"
            add(0.8, f"ref spiral arms turn {turn} going out ({sp_r:+.2f}), ours {sp_o:+.2f} → vortex / orbit that way")
        if orr["coherence"] >= 0.6 and oo["coherence"] < 0.35:
            add(0.7, f"ref oriented (coherence {orr['coherence']:.2f}), ours isotropic ({oo['coherence']:.2f}) → align the texture (flowField, hatch)")
    kr, ko = R["pixel_grid"]["size"], O["pixel_grid"]["size"]
    if kr >= 2 and ko != kr:
        ph = R["pixel_grid"].get("phase")
        add(1.2, f"ref pixel grid {kr} px" + (f" (phase {ph[0]}, {ph[1]})" if ph else "") + f", ours {ko} → post.pixelate size {kr}"
                 f" (draw at 1/{kr}, scale up nearest)")
    elif ko >= 2 and kr == 1:
        add(0.6, f"ours on a {ko}-px grid, ref is not → render at full resolution")
    sr_, so_ = R.get("screen"), O.get("screen")
    if sr_ and (not so_ or not 0.87 <= so_["cell"] / sr_["cell"] <= 1.15 or abs((so_["cell_angle"] - sr_["cell_angle"] + 90) % 180 - 90) > 8):
        mine = "none" if not so_ else f"{so_['cell']:.2f} px at {so_['cell_angle']:.0f}°"
        add(1.0 if not so_ else 0.8, f"ref screen: {sr_['cell']:.2f} px cell at {sr_['cell_angle']:.0f}°, ours {mine} → post.halftone "
                 f"cell {sr_['cell']:.2f} angle {np.radians(sr_['cell_angle']):.2f} (radians)")
    elif so_ and not sr_ and so_["power"] >= 0.06:
        add(0.7, f"ours shows a regular screen ({so_['cell']:.2f} px at {so_['cell_angle']:.0f}°) the ref lacks → an irregular "
                 "process (stipple, errorDiffuse, grain) instead of halftone / ordered dither")
    cr = ((R.get("convergence") or {}).get("points") or [None])[0]
    co = ((O.get("convergence") or {}).get("points") or [None])[0]
    if cr and not co:
        add(1.1, f"ref lines converge at ({cr['x']:.0f}, {cr['y']:.0f}) ({cr['rays']}+ rays over {cr['span'][0]:.0f}°–{cr['span'][1]:.0f}°), "
                 "ours nowhere → draw them from that point (strokes rays)")
    elif cr and co:
        off = float(np.hypot(co["x"] - cr["x"], co["y"] - cr["y"]))
        if off > 4:
            add(1.0, f"fan origin off by ({co['x'] - cr['x']:+.0f}, {co['y'] - cr['y']:+.0f}) px → move it to ({cr['x']:.0f}, {cr['y']:.0f})")
        k = co["rays"] / max(cr["rays"], 1)
        if not 0.8 <= k <= 1.25:
            add(0.6, f"{co['rays']} separate rays vs ref {cr['rays']} → {'fewer' if k > 1 else 'more'} rays (×{1 / k:.2f}), "
                     "or bundle them closer (bundles count as one)")
        kr = co["reach"]["p90"] / max(cr["reach"]["p90"], 1)
        if not 0.85 <= kr <= 1.18:
            add(0.5, f"rays reach {co['reach']['p90']:.0f} px (p90) vs ref {cr['reach']['p90']:.0f} → reach ×{1 / kr:.2f}")
    for w in (ctx.get("region") or {}).get("worst", []):
        span = lambda a, name: f"{name} {a[0]}" if a[0] == a[1] else f"{name}s {a[0]}–{a[1]}"
        add(w["de"] / 0.1 * min(2.0, np.sqrt(w["cells"])), f"{w['where']} ({span(w['rows'], 'row')}, {span(w['cols'], 'col')} of 8×8) ΔE up to {w['de']:.2f}, "
            f"{w['what']}: shape or placement differs here; compare the frames there")
    if ctx.get("resized"):
        add(0.3, f"ours rendered at {ctx['resized'][0]}×{ctx['resized'][1]}, ref {ctx['size'][0]}×{ctx['size'][1]}: px numbers are after resizing; render at the ref size")
    if ctx.get("gap", 1) > 2 and ctx["animated"]:
        add(0.2, f"renders are {ctx['gap']} frames apart: capture consecutive frames (--frames 0:12) for motion numbers")
    out.sort(key=lambda x: -x[0])
    return [t for _, t in out]


# ---------------------------------------------------------------- drawing

def draw_rose(d, cx, cy, R, rose, col, angle=None):
    rose = np.asarray(rose, np.float64)
    top = max(rose.max(), 1e-9)
    pts = []
    for k in range(72):
        a = np.radians(k * 5)
        r = R * np.sqrt(rose[k % 36] / top)
        pts.append((cx + r * np.cos(a), cy - r * np.sin(a)))
    d.polygon(pts, outline=col)
    if angle is not None:
        a = np.radians(angle)
        d.line([(cx - R * np.cos(a), cy + R * np.sin(a)), (cx + R * np.cos(a), cy - R * np.sin(a))], fill=col, width=1)


def draw_measures(sheet, d, x0, y, R, O, fS, fT):
    """roses, edge bars, palette swatches, stroke numbers: a block 250 px tall from (x0, y)"""
    grey_c, green = "#9a9a9a", "#7dff8a"
    orr, oo = R["orientation"], O["orientation"]
    d.text((x0, y), "ORIENTATION  grey ref · green ours", font=fT, fill=grey_c)
    for i, (o, col) in enumerate(((orr, grey_c), (oo, green))):
        cx, cy = x0 + 100 + i * 220, y + 120
        d.ellipse([cx - 90, cy - 90, cx + 90, cy + 90], outline="#2a2a2a")
        d.line([(cx - 90, cy), (cx + 90, cy)], fill="#2a2a2a")
        if o.get("rose"):
            draw_rose(d, cx, cy, 88, o["rose"], col, o.get("angle"))
            d.text((cx - 95, y + 216), f"lin {o['linearity']:.2f} par {o['parallel']:.2f}", font=fS, fill=col)
            d.text((cx - 95, y + 234), f"rad {o['radial'] or 0:.2f} tan {o['tangential'] or 0:.2f} sp {o['spiral'] or 0:+.2f}", font=fS, fill=col)
    x = x0 + 460
    er, eo = R["edges"], O["edges"]
    d.text((x, y), "EDGES  hardness · 10–90 % width", font=fT, fill=grey_c)
    for i, (e, col, name) in enumerate(((er, grey_c, "ref"), (eo, green, "ours"))):
        yy = y + 30 + i * 50
        d.text((x, yy + 4), name, font=fS, fill=col)
        d.rectangle([x + 50, yy, x + 310, yy + 22], outline="#333")
        if e.get("hardness") is not None:
            d.rectangle([x + 50, yy, x + 50 + 260 * e["hardness"], yy + 22], fill=col)
            d.text((x + 50, yy + 26), f"{e['hardness']:.2f} · {e['width_px']:.1f} px · blur σ {e['blur_px']:.1f}", font=fS, fill=col)
    d.text((x, y + 140), "share by hardness  soft → hard", font=fS, fill=grey_c)
    for i, (e, col) in enumerate(((er, grey_c), (eo, green))):
        if e.get("hist"):
            for k, v in enumerate(e["hist"]):
                bx = x + 10 + k * 60 + i * 24
                d.rectangle([bx, y + 240 - 70 * (v or 0), bx + 20, y + 240], fill=col)
    x = x0 + 800
    pr, po = R["palette_stats"], O["palette_stats"]
    d.text((x, y), "PALETTE  colours that matter, by share", font=fT, fill=grey_c)
    for i, (p, col, name) in enumerate(((pr, grey_c, "ref"), (po, green, "ours"))):
        yy = y + 30 + i * 105
        d.text((x, yy), f"{name}: {p['label']}, {p['count']} colours, chroma {p['chroma_mean']:.3f}, M {p['colourfulness']:.0f}", font=fS, fill=col)
        cols = p["colours"] or []
        tot = sum(c["share"] for c in cols) or 1
        cx = x
        for c in cols:
            wdt = 420 * c["share"] / tot
            d.rectangle([cx, yy + 22, cx + max(wdt, 1), yy + 72], fill=c["hex"])
            if wdt > 60:
                d.text((cx + 4, yy + 76), f"{c['hex']} {c['share']:.2f}", font=fS, fill=col)
            cx += wdt
        d.rectangle([x, yy + 22, x + 420, yy + 72], outline="#333")
    x = x0 + 1260
    sr, so = R["strokes"], O["strokes"]
    d.text((x, y), "STROKES  ref / ours", font=fT, fill=grey_c)
    rows = [("line-like", lambda s: s.get("line_likeness")), ("width px", lambda s: (s.get("width") or {}).get("median")),
            ("p10–p90", lambda s: None if not s.get("width") else f"{s['width']['p10']:.1f}–{s['width']['p90']:.1f}"),
            ("straight", lambda s: (s.get("curvature") or {}).get("straight_share")),
            ("turn °/px", lambda s: (s.get("curvature") or {}).get("turn_deg_per_px")),
            ("wobble", lambda s: (s.get("curvature") or {}).get("wobble")), ("density", lambda s: s.get("density")),
            ("junctions", lambda s: s.get("junctions")), ("ink share", lambda s: s.get("ink_share"))]
    fmt = lambda v: "–" if v is None else v if isinstance(v, str) else f"{v:.2f}" if isinstance(v, float) else str(v)
    for k, (name, get) in enumerate(rows):
        yy = y + 30 + k * 22
        d.text((x, yy), f"{name:<10}", font=fS, fill=grey_c)
        d.text((x + 100, yy), f"{fmt(get(sr)):>9}", font=fS, fill=grey_c)
        d.text((x + 190, yy), f"{fmt(get(so)):>9}", font=fS, fill=green)


# ---------------------------------------------------------------- run

def run(sketch, ref=None, draw=True):
    sketch = Path(sketch).resolve()
    piece = json.loads((sketch / "piece.json").read_text(encoding="utf-8"))
    ref = ref or piece.get("ref")
    if not ref:
        sys.exit('piece.json has no "ref" (a manifest id or an image path); pass --ref')
    if ref.startswith("arena-"):
        e = ref_entry(ref)
        media = e.get("file") or e.get("preview")   # an embed (one frame of a video) has no file, only its preview
        if not media:
            sys.exit(f"{ref} has no file or preview on disk to compare against")
        ref_path, title = ROOT / e["dir"] / media, e["title"]
    else:
        ref_path = Path(ref) if Path(ref).is_absolute() else sketch / ref
        if not ref_path.exists():
            sys.exit(f"reference {ref} not found")
        title = ref_path.name
    ref_frames, durs = gif_frames(ref_path)
    size = ref_frames[0].size
    rd = sketch / "renders"
    files = sorted(rd.glob("frame_*.png"), key=lambda p: int(re.findall(r"\d+", p.stem)[-1]))
    if not files:
        sys.exit("no renders: run tools/capture.mjs first")
    ours_raw = [Image.open(p).convert("RGB") for p in files]
    our_idx = [int(re.findall(r"\d+", p.stem)[-1]) for p in files]
    resized = None if ours_raw[0].size == size else ours_raw[0].size
    ours = [o.resize(size, Image.LANCZOS) for o in ours_raw]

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

    # the metrics.py measures, the same way for both sides (threshold and polarity from the reference)
    g0 = M.grey(np.asarray(ref_frames[0], np.float32) / 255)
    thr = M.otsu(g0)
    ink_dark = (g0 < thr).mean() <= 0.5
    fgm = (g0 < thr) if ink_dark else (g0 >= thr)
    ys, xs = np.nonzero(fgm)
    centre = (float(xs.mean()), float(ys.mean())) if len(xs) else (size[0] / 2, size[1] / 2)
    R = measure_side(ref_frames, list(range(len(ref_frames))), centre, thr, ink_dark)
    O = measure_side(ours, our_idx, centre, thr, ink_dark, levels=R["strokes"].get("levels"))
    for k, (a, b, s) in new_sims(R, O).items():
        m[k] = {"ref": a, "ours": b, "sim": float(np.clip(s, 0, 1))}
    de, dL, dC = region_grid(mean_rgb(ref_frames), mean_rgb(ours))
    m["region"] = region_report(de, dL, dC)
    # radial and layout only count where the reference has them: a centre (radial / tangential / spiral structure)
    # and a figure (cell means that differ: a stochastic texture or a streak field has neither, and their sims
    # there are noise)
    orr = R["orientation"]
    centred = max(orr.get("radial") or 0, orr.get("tangential") or 0, abs(orr.get("spiral") or 0))
    cells = np.asarray(Image.fromarray((rmean * 255).astype(np.uint8)).resize((8, 8), Image.BOX), np.float32) / 255
    figure = float(cells.std() / max(float(rmean.std()), 1e-6))
    m["radial"]["centred"], m["layout"]["figure"] = round(centred, 3), round(figure, 3)
    used = {k: WEIGHTS.get(k, 1) for k in m}
    used["radial"] = round(WEIGHTS["radial"] * float(np.clip(centred / 0.3, 0, 1)), 3)
    used["layout"] = round(WEIGHTS["layout"] * float(np.clip((figure - 0.2) / 0.3, 0, 1)), 3)
    overall = float(sum(m[k]["sim"] * w for k, w in used.items()) / sum(used.values()))
    _, gap = consecutive_run(our_idx)
    lum = [np.asarray(o.convert("L"), np.float32) for o in ours]
    flat_ours = None
    if max(float(a.max() - a.min()) for a in lum) < 4:          # every render a single colour
        flat_ours = "#%02x%02x%02x" % tuple(int(v) for v in np.asarray(ours[0], np.float32).reshape(-1, 3).mean(0).round())
    ctx = {"animated": len(ref_frames) > 1 and len(ours) > 1, "dark": bool(g0.mean() < 0.5), "resized": resized,
           "size": size, "gap": gap, "thr": thr, "ink_dark": bool(ink_dark), "region": m["region"], "flat_ours": flat_ours}
    dl = deltas(R, O, ctx)
    result = {"overall": overall, **m, "weights": used, "measures": {"ref": R, "ours": O}, "deltas": dl}
    (rd / "metrics.json").write_text(json.dumps(result, indent=2, default=lambda o: o.item() if hasattr(o, "item") else str(o)), encoding="utf-8")
    if draw:
        draw_sheets(sketch, title, ref_frames, ours, durs, size, rmean, omean, rprof, oprof, m, overall, R, O, dl, rd, de, used)
    return result


def draw_sheets(sketch, title, ref_frames, ours, durs, size, rmean, omean, rprof, oprof, m, overall, R, O, dl, rd, de, used):
    # --- compare.png (small references scale up by whole pixels, large ones down to a 260-px row) ---
    z = max(1, round(260 / size[1])) if size[1] <= 520 else 260 / size[1]
    tw, th = round(size[0] * z), round(size[1] * z)
    rs = Image.NEAREST if z >= 1 else Image.LANCZOS
    pk = lambda fr: [fr[round(i * (len(fr) - 1) / 5)] for i in range(6)] if len(fr) > 1 else fr
    rows = [("REFERENCE", pk(ref_frames)), ("OURS", pk(ours))]
    pad, lab = 14, 110
    W = max(lab + 6 * (tw + pad) + pad, lab + pad + 1560)
    Hm = 260
    H = 60 + 2 * (th + pad) + th + 2 * pad + Hm + 2 * pad + 40 + 22 * (len(m) + 2) + 22 * (len(dl) + 3)
    sheet = Image.new("RGB", (W, H), "#0b0b0b")
    d = ImageDraw.Draw(sheet)
    fH, fS, fT = font(18), font(14), font(15)
    d.text((pad, 18), f"{sketch.name}  vs  {title[:60]}   overall {overall:.2f}", font=fH, fill="#7dff8a")
    y = 60
    for name, fr in rows:
        d.text((pad, y + 6), name, font=fS, fill="#9a9a9a")
        for i, f in enumerate(fr):
            sheet.paste(f.resize((tw, th), rs), (lab + pad + i * (tw + pad), y))
        y += th + pad
    # averages + radial profiles
    d.text((pad, y + 6), "AVERAGE", font=fS, fill="#9a9a9a")
    for i, a in enumerate((rmean, omean)):
        sheet.paste(Image.fromarray((a * 255).astype(np.uint8)).convert("RGB").resize((tw, th), rs),
                    (lab + pad + i * (tw + pad), y))
    px, pw = lab + pad + 2 * (tw + pad), 3 * tw
    d.rectangle([px, y, px + pw, y + th], outline="#333")
    top = max(rprof.max(), oprof.max(), 1e-6)
    for prof, col in ((rprof, "#9a9a9a"), (oprof, "#7dff8a")):
        pts = [(px + i * pw / (len(prof) - 1), y + th - prof[i] / top * (th - 10)) for i in range(len(prof))]
        d.line(pts, fill=col, width=2)
    d.text((px + 6, y + 4), "radial profile: grey ref, green ours", font=fS, fill="#9a9a9a")
    draw_regions(sheet, d, lab + pad + 5 * (tw + pad), y, tw, th, de, rmean, fS)
    y += th + 2 * pad
    d.text((pad, y + 6), "MEASURES", font=fS, fill="#9a9a9a")
    draw_measures(sheet, d, lab + pad, y, R, O, fS, fT)
    y += Hm + 2 * pad
    d.text((pad, y), f"{'metric':<12}{'ref':>10}{'ours':>10}{'sim':>8}{'weight':>8}", font=fS, fill="#9a9a9a")
    y += 22
    for k, v in m.items():
        num = lambda x: f"{x:>10.4f}" if isinstance(x, (int, float)) and not isinstance(x, bool) else f"{'nan':>10}"
        line = f"{k:<12}{num(v.get('ref'))}{num(v.get('ours'))}{v['sim']:>8.2f}{used.get(k, 1):>8.2f}"
        d.text((pad, y), line, font=fS, fill="#f0f0f0")
        y += 22
    y += 22
    d.text((pad, y), "DELTAS  what to change, most important first", font=fS, fill="#9a9a9a")
    y += 22
    for t in dl:
        d.text((pad, y), "→ " + t, font=fS, fill="#ffd27d")
        y += 22
    if not dl:
        d.text((pad, y), "none above the thresholds: look at the frames", font=fS, fill="#9a9a9a")
    sheet.save(rd / "compare.png")

    # --- compare.gif: reference | ours (one shared palette: per-frame median cut cost seconds per frame) ---
    n = max(len(ref_frames), len(ours))
    frames = []
    for i in range(n):
        f = Image.new("RGB", (2 * tw + pad, th), "#0b0b0b")
        f.paste(ref_frames[i % len(ref_frames)].resize((tw, th), rs), (0, 0))
        f.paste(ours[i % len(ours)].resize((tw, th), rs), (tw + pad, 0))
        frames.append(f)
    probe = [frames[round(i * (n - 1) / 5)] for i in range(6)] if n > 1 else frames
    strip = Image.new("RGB", (probe[0].width, probe[0].height * len(probe)))
    for i, f in enumerate(probe):
        strip.paste(f, (0, i * probe[0].height))
    pal = strip.resize((max(1, strip.width // 4), max(1, strip.height // 4))).quantize(255)
    frames = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    frames[0].save(rd / "compare.gif", save_all=True, append_images=frames[1:],
                   duration=int(np.median(durs)), loop=0)


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    args = sys.argv[1:]
    ref = None
    if "--ref" in args:
        i = args.index("--ref")
        ref = args[i + 1]
        args = args[:i] + args[i + 2:]
    if not args:
        sys.exit("usage: python tools/compare.py <sketch dir> [--ref arena-id | image path]")
    r = run(args[0], ref)
    sims = {k: round(v["sim"], 3) for k, v in r.items() if isinstance(v, dict) and "sim" in v}
    print(json.dumps(sims | {"overall": round(r["overall"], 3)}))
    for t in r["deltas"]:
        print("- " + t)


if __name__ == "__main__":
    main()
