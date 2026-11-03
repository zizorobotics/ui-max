"""Turn a reference into a trace: measurements in the engine's vocabulary, for bots and for compare.py.

  python tools/analyze.py arena-177496            # one manifest id → <item dir>/trace.json
  python tools/analyze.py --calibration           # every calibration piece
  python tools/analyze.py path/to/file.gif -o trace.json

A trace says what the piece *is* in numbers: size, frames, loop, whether it is 1-bit, palette, ink,
detail scale, radial and angular structure, per-frame motion (rotation / translation), dot and
blob statistics, grain. A bot reads it before building; compare.py reads it after.
"""
import argparse, json, sys


def _js(o):
    return o.item() if hasattr(o, 'item') else str(o)
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent


def frames_of(path, max_frames=120):
    im = Image.open(path)
    n = getattr(im, "n_frames", 1)
    idx = list(range(n)) if n <= max_frames else [round(i * (n - 1) / (max_frames - 1)) for i in range(max_frames)]
    out, durs = [], []
    for k in idx:
        im.seek(k); out.append(np.asarray(im.convert("RGB"), np.float32) / 255); durs.append(im.info.get("duration") or 100)
    return out, durs, n


def gray(f):
    return f @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def palette(f, n=5):
    q = Image.fromarray((f * 255).astype(np.uint8)).resize((128, 128)).quantize(n)
    pal = np.array(q.getpalette()[:n * 3]).reshape(-1, 3)
    counts = np.bincount(np.asarray(q).ravel(), minlength=n)
    order = np.argsort(-counts)
    return [{"hex": "#%02x%02x%02x" % tuple(pal[i]), "share": round(float(counts[i] / counts.sum()), 3)} for i in order]


def spectral(g):
    f = np.abs(np.fft.fftshift(np.fft.fft2(g - g.mean()))) ** 2
    h, w = g.shape; y, x = np.indices(f.shape)
    r = np.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2)); m = (r <= 1) & (r > 0.01)
    total = f[m].sum() + 1e-9
    return {"scale": round(float((f[m] * r[m]).sum() / total), 4),          # 0 broad … 1 pixel-fine
            "grain": round(float(f[m & (r > 0.5)].sum() / total), 4)}        # share of energy in the top octave


def radial_angular(g, cx, cy):
    h, w = g.shape; y, x = np.indices(g.shape)
    r = np.hypot(x - cx, y - cy); th = np.arctan2(y - cy, x - cx)
    rmax = max(np.hypot(cx, cy), np.hypot(w - cx, cy), np.hypot(cx, h - cy), np.hypot(w - cx, h - cy))
    bins = 16
    idx = np.clip((r / rmax * bins).astype(int), 0, bins - 1)
    prof = np.bincount(idx.ravel(), g.ravel(), bins) / np.maximum(np.bincount(idx.ravel(), None, bins), 1)
    arms = []
    for b in range(1, bins):
        m = (idx == b) & (g > g.mean() + g.std())
        if m.sum() < 30: arms.append(None); continue
        hist, _ = np.histogram(th[m], bins=360, range=(-np.pi, np.pi))
        P = np.abs(np.fft.rfft(hist)) ** 2; P[0] = 0
        k = int(np.argmax(P[:90])); arms.append(k if P[k] > 4 * np.median(P[1:90]) else None)
    return {"profile": [round(float(v), 4) for v in prof], "arms_by_ring": arms}


def motion(frames_g, cx, cy):
    """per consecutive pair: rigid rotation (deg) and translation (px) that best explain the change"""
    out = []
    for a, b in zip(frames_g[:-1], frames_g[1:]):
        # translation by phase correlation
        F = np.fft.fft2(a - a.mean()) * np.conj(np.fft.fft2(b - b.mean()))
        cc = np.fft.ifft2(F / (np.abs(F) + 1e-9)).real
        py, px = np.unravel_index(np.argmax(cc), cc.shape)
        h, w = a.shape; dx = px if px <= w / 2 else px - w; dy = py if py <= h / 2 else py - h
        # rotation by polar correlation of the strong pixels
        def polar(g):
            y, x = np.nonzero(g > g.mean() + g.std())
            if len(x) < 20: return None
            th = (np.arctan2(y - cy, x - cx) + np.pi) / (2 * np.pi) * 720
            r = np.hypot(x - cx, y - cy)
            H, _, _ = np.histogram2d(r, th, bins=[24, 720], range=[[0, max(h, w) / 2], [0, 720]])
            return H
        A, B = polar(a), polar(b)
        rot = None
        if A is not None and B is not None:
            FA, FB = np.fft.rfft(A, axis=1), np.fft.rfft(B, axis=1)
            c = np.fft.irfft((FA * np.conj(FB)).sum(0), n=720)
            k = int(np.argmax(c)); rot = (k if k <= 360 else k - 720) * 0.5
            rot = -rot
        out.append({"dx": int(-dx), "dy": int(-dy), "rot_deg": None if rot is None else round(float(rot), 2), "change": round(float(np.abs(a - b).mean()), 4)})
    return out


def blobs(binary):
    """connected components of a binary image: count and size distribution (dots, stipple, particles)"""
    from scipy import ndimage
    lab, n = ndimage.label(binary)
    if n == 0: return {"count": 0}
    sizes = np.bincount(lab.ravel())[1:]
    return {"count": int(n), "size_median": float(np.median(sizes)), "size_p90": float(np.percentile(sizes, 90)),
            "single_pixel_share": round(float((sizes == 1).mean()), 3)}


def loop_length(frames_g):
    if len(frames_g) < 3: return None
    a = frames_g[0]
    d = [float(np.abs(a - f).mean()) for f in frames_g]
    best = None
    for k in range(2, len(d)):
        if d[k] < 0.25 * np.median(d[1:]) and (best is None or d[k] < d[best]): best = k
    return best


def analyze(path):
    frames, durs, n_total = frames_of(path)
    g = [gray(f) for f in frames]
    h, w = g[0].shape
    mid = frames[len(frames) // 2]
    vals = np.unique((g[0] * 255).round().astype(int))
    onebit = len(vals) <= 2
    ink_mask = [(x > 0.5) for x in g]
    bright_frac = float(np.mean([m.mean() for m in ink_mask]))
    dark_bg = g[0].mean() < 0.5
    fg = [m if dark_bg else ~m for m in ink_mask]        # foreground = the rarer tone
    ys, xs = np.nonzero(fg[0]); cx, cy = (float(xs.mean()), float(ys.mean())) if len(xs) else (w / 2, h / 2)
    mean_g = np.mean(g, axis=0)
    t = {
        "size": [w, h], "frames": n_total, "fps_est": round(1000 / float(np.median(durs)), 2) if n_total > 1 else None,
        "loop_est": loop_length(g) if n_total > 1 else None,
        "onebit": onebit, "dark_background": dark_bg, "foreground_share": round(float(np.mean([m.mean() for m in fg])), 4),
        "luma": {"mean": round(float(mean_g.mean()), 4), "std": round(float(mean_g.std()), 4)},
        "palette": palette(mid),
        "detail": round(float(np.mean([np.abs(np.diff(x, axis=0)).mean() + np.abs(np.diff(x, axis=1)).mean() for x in g])), 4),
        "spectrum": spectral(g[0]),
        "centroid": [round(cx, 1), round(cy, 1)],
        "radial": radial_angular(fg[0].astype(np.float32), cx, cy),
        "blobs": blobs(fg[0]),
        "motion": motion(g[:40], cx, cy) if n_total > 1 else [],
    }
    m = t["motion"]
    if m:
        rots = [x["rot_deg"] for x in m if x["rot_deg"] is not None]
        t["motion_summary"] = {"rot_deg_median": round(float(np.median(rots)), 2) if rots else None,
                               "dx_median": float(np.median([x["dx"] for x in m])), "dy_median": float(np.median([x["dy"] for x in m])),
                               "change_mean": round(float(np.mean([x["change"] for x in m])), 4)}
    # a few words a bot can act on
    hints = []
    if onebit: hints.append("1-bit: render hard two-tone, no anti-aliasing (post.onebit)")
    if t["blobs"].get("single_pixel_share", 0) > 0.8: hints.append("foreground is single pixels: a dot/point process, not strokes")
    arms = [a for a in t["radial"]["arms_by_ring"][1:] if a]   # the innermost ring is too crowded to count
    if len(arms) >= 4 and (max(arms) - min(arms)) >= 6: hints.append(f"radial structure with arm count rising {min(arms)}→{max(arms)} outward: a spiral / rotating-spray process")
    elif len(arms) >= 4: hints.append(f"radial structure, ~{int(np.median(arms))} arms")
    if m and t["motion_summary"]["rot_deg_median"] and abs(t["motion_summary"]["rot_deg_median"]) > 1: hints.append(f"whole-image rotation ≈ {t['motion_summary']['rot_deg_median']}° per frame")
    if t["spectrum"]["grain"] > 0.25: hints.append("strong high-frequency energy: grain / dither / stipple (post.silver, post.dither)")
    if t["luma"]["std"] < 0.08 and not onebit: hints.append("low contrast, soft: gradients and blur (chroma-field kit)")
    t["hints"] = hints
    return t


def main():
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    ap = argparse.ArgumentParser()
    ap.add_argument("target", nargs="?", help="manifest id (arena-123) or a file path")
    ap.add_argument("--calibration", action="store_true")
    ap.add_argument("-o", "--out")
    a = ap.parse_args()
    manifest = json.loads((ROOT / "collection" / "manifest.json").read_text(encoding="utf-8"))["items"]
    targets = []
    if a.calibration:
        targets = [e for e in manifest if e.get("calibration") and e.get("file")]
    elif a.target and a.target.startswith("arena-"):
        targets = [e for e in manifest if e["id"] == a.target]
    elif a.target:
        t = analyze(a.target); out = Path(a.out or Path(a.target).with_name("trace.json"))
        out.write_text(json.dumps(t, indent=1, default=_js), encoding="utf-8"); print(out); return
    for e in targets:
        d = ROOT / e["dir"]
        try:
            t = analyze(d / e["file"]); t["id"] = e["id"]; t["family"] = e.get("family"); t["role"] = e.get("calibration")
            (d / "trace.json").write_text(json.dumps(t, indent=1, default=_js), encoding="utf-8")
            print(f"{e['id']:<14} {e.get('family', ''):<17} {t['size']}  frames {t['frames']}  loop {t['loop_est']}  {'; '.join(t['hints'])[:110]}")
        except Exception as ex:
            print(f"{e['id']:<14} failed: {ex}")


if __name__ == "__main__":
    main()
