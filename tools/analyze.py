"""Turn a reference into a trace: measurements in the engine's vocabulary, for bots and for compare.py.

  python tools/analyze.py arena-177496            # one manifest id → <item dir>/trace.json
  python tools/analyze.py --calibration           # every calibration piece
  python tools/analyze.py path/to/file.gif -o trace.json

A trace says what the piece *is* in numbers: size, frames, loop, whether it is 1-bit, palette, ink,
detail scale, radial and angular structure, per-frame motion (rotation / translation), dot and
blob statistics, grain. A bot reads it before building; compare.py reads it after.

From tools/metrics.py (see its docstrings for every number): `edges` (hardness 0..1, 10–90 % width),
`orientation` (rose, dominant angles, linearity, parallel, radial / tangential / spiral), `palette_stats`
(colours that matter, chroma, colourfulness, label), `strokes` (width, curvature, density, line_likeness),
`grain` (amplitude and size in flat areas), `pixel_grid`, `motion_type` (still | rotate | translate | pulse |
flicker | flow), `convergence`, `staves` (a score's five-line staves: each system's rect and bar lines for the strokes
`staff` / `notes` generators); then `hints` in the foundation's words and `vibe_guess` (top three of the 13 vibes,
with how sure it is).
"""
import argparse, json, sys


def _js(o):
    return o.item() if hasattr(o, 'item') else str(o)
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import metrics as M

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
    counts = np.bincount(np.asarray(q).ravel(), minlength=len(pal))[:len(pal)]   # a flat image has one entry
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
    """per consecutive pair: rigid rotation (deg) and translation (px) that best explain the change
    (the code lives in metrics.motion_pairs so compare.py measures ours the same way)"""
    return M.motion_pairs(frames_g, cx, cy)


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
    if 1 < n_total <= len(durs):
        # the gif's own timing: a frame held far longer than the rest is a pause or a cut, not motion; `starts` is where
        # each gif frame begins on a piece playing at 1000 / median ms, so capturing those frames pairs 1:1 with the gif
        med = float(np.median(durs))
        starts, acc = [], 0.0
        for dur in durs:
            starts.append(int(round(acc / med)))
            acc += dur
        t["timing"] = {"durations_ms": [int(dur) for dur in durs], "median_ms": round(med, 1), "total_ms": int(sum(durs)),
                       "holds": [[k, int(dur)] for k, dur in enumerate(durs) if dur >= 2 * med],
                       "loop_frames": int(round(sum(durs) / med)), "starts": starts}
    m = t["motion"]
    if m:
        rots = [x["rot_deg"] for x in m if x["rot_deg"] is not None]
        t["motion_summary"] = {"rot_deg_median": round(float(np.median(rots)), 2) if rots else None,
                               "dx_median": float(np.median([x["dx"] for x in m])), "dy_median": float(np.median([x["dy"] for x in m])),
                               "change_mean": round(float(np.mean([x["change"] for x in m])), 4)}
    # the measures of tools/metrics.py, on up to three frames spread over the piece
    pick = [frames[round(i * (len(frames) - 1) / 2)] for i in range(3)] if len(frames) >= 3 else frames
    t.update(M.measure(pick, centre=(cx, cy)))
    t["staves"] = M.staves(pick[:1])                     # a score's staves and bar lines (the reference only: not in compare)
    if n_total > 1:
        step = (n_total - 1) / max(len(frames) - 1, 1)          # frames_of() spreads long gifs over 120 frames
        mt = M.motion_type(g[:40], m, cx, cy, step=step)
        t["motion_type"] = mt.pop("label")
        t["motion_summary"].update(mt)
    else:
        t["motion_type"] = "still"
    # a few words a bot can act on
    hints = []
    if onebit: hints.append("1-bit: render hard two-tone, no anti-aliasing (post.onebit)")
    if t["blobs"].get("single_pixel_share", 0) > 0.8: hints.append("foreground is single pixels: a dot/point process, not strokes")
    arms = [a for a in t["radial"]["arms_by_ring"][1:] if a]   # the innermost ring is too crowded to count
    o = t["orientation"]
    # arm counts name a process only with motion behind them (a rotating dot swirl); a still centred point pattern
    # gets the geometry when its arm count holds from ring to ring; anything else centred is no evidence at all
    spins = t.get("motion_type") == "rotate"
    centred = max(o.get("radial") or 0, o.get("tangential") or 0, abs(o.get("spiral") or 0)) >= 0.45
    points = t["blobs"].get("single_pixel_share", 0) >= 0.5
    if spins and len(arms) >= 4 and (max(arms) - min(arms)) >= 6: hints.append(f"radial structure with arm count rising {min(arms)}→{max(arms)} outward: a spiral / rotating-spray process")
    elif spins and len(arms) >= 4: hints.append(f"radial structure, ~{int(np.median(arms))} arms, turning")
    elif centred and points and len(arms) >= 4 and max(arms) <= 1.5 * min(arms): hints.append(f"radial structure, ~{int(np.median(arms))} arms")
    if m and t.get("motion_type") == "rotate":
        hints.append(f"whole-image rotation ≈ {t['motion_summary'].get('rot_deg_per_frame', t['motion_summary']['rot_deg_median'])}° per frame (+ = clockwise on screen)")
    if t["spectrum"]["grain"] > 0.25: hints.append("strong high-frequency energy: grain / dither / stipple (post.silver, post.dither)")
    if t["luma"]["std"] < 0.08 and not onebit and (t["edges"].get("hardness") or 0) < 0.6:   # (moving hard lines average grey)
        hints.append("low contrast, soft: gradients and blur (chroma-field kit)")
    t["hints"] = hints + measure_hints(t)
    t["vibe_guess"] = vibe_guess(t)
    return t


# ---------------------------------------------------------------- hints from the metrics

def frame_list(frames):
    """[0, 50, 51, 52, 53] → '0,50:54' (capture.mjs --frames: ranges end-exclusive)"""
    parts, k = [], 0
    while k < len(frames):
        j = k
        while j + 1 < len(frames) and frames[j + 1] == frames[j] + 1:
            j += 1
        parts.append(str(frames[k]) if j - k < 2 else f"{frames[k]}:{frames[j] + 1}")
        if 0 < j - k < 2:
            parts.extend(str(v) for v in frames[k + 1:j + 1])
        k = j + 1
    return ",".join(parts)


def measure_hints(t):
    """the new measures said in the foundation's words (one line each, a bot pastes them into its plan)"""
    out = []
    e, o, p = t.get("edges") or {}, t.get("orientation") or {}, t.get("palette_stats") or {}
    s, gr, pg = t.get("strokes") or {}, t.get("grain") or {}, t.get("pixel_grid") or {}
    h, w, b, hist = e.get("hardness"), e.get("width_px"), e.get("blur_px"), e.get("hist") or [0] * 5
    tm = t.get("timing") or {}
    if tm.get("holds"):
        fps = 1000 / tm["median_ms"]
        held = ", ".join(f"frame {k} {ms} ms" for k, ms in tm["holds"][:3])
        out.append(f"held frames ({held}): pauses or cuts, not motion; play at fps {fps:g} with loop {tm['loop_frames']} and capture "
                   f"one frame per gif frame: --frames {frame_list(tm['starts'])} (compare.py pairs frames in order)")
    if (e.get("ramp_share") or 0) >= 0.25:
        out.append(f"smooth gradients over {e['ramp_share']:.0%} of the picture: ramps and soft fields (blur, gradients), not flat fills")
    if h is not None:
        soft, crisp = (hist[0] or 0) + (hist[1] or 0), hist[4] or 0
        if soft >= 0.25 and crisp >= 0.25:
            out.append(f"mixed edges: crisp ({crisp:.0%} of edges) over soft ({soft:.0%}): draw the shapes crisp, blur only the glow / gradient layer")
        elif h >= 0.75:
            out.append(f"hard edges ({h:.2f}, 10–90 % over {w:.1f} px): threshold or onebit, no bloom or blur")
        elif h <= 0.35:
            out.append(f"soft edges ({h:.2f}, 10–90 % over {w:.1f} px ≈ blur σ {b:.1f}): post.blur radius {b / 1.64:.1f} or bloom; no threshold")
        else:
            out.append(f"medium edges ({h:.2f}, {w:.1f} px): anti-aliased or slightly soft; blur radius ≤ {max(b / 1.64, 0.3):.1f}, no threshold")
    lin, par, cohr = o.get("linearity"), o.get("parallel"), o.get("coherence")
    rad, tan, spi = o.get("radial") or 0, o.get("tangential") or 0, o.get("spiral") or 0
    cen = o.get("centre") or [0, 0]
    about = f"about ({cen[0]:.0f}, {cen[1]:.0f})"
    moving = t.get("motion_type") in ("rotate", "pulse", "flow")
    process = lambda strength: strength >= 0.6 or moving          # name a process only with strong or moving evidence
    if lin is not None and cohr is not None and cohr >= 0.25:
        if par >= 0.5 and lin >= 0.6 and o.get("angle") is not None:
            out.append(f"dominant orientation {o['angle']:.0f}°, linearity {lin:.2f}, parallel {par:.2f}: parallel lines (hatch, line field, scanlines)")
        elif rad >= 0.45:
            out.append(f"radial structure ({rad:.2f}) {about}: " + ("straight spokes" if lin >= 0.6 else "curving rays")
                       + (("; emit or draw along radii" if lin >= 0.6 else "; radial emit with curl") if process(rad) else ""))
        elif tan >= 0.45:
            out.append(f"concentric structure ({tan:.2f}) {about}: " + ("nested outlines with straight sides (polygons)" if lin >= 0.75
                       else "rings" + ("; ring emitters, orbit" if process(tan) else "")))
        elif abs(spi) >= 0.45:
            out.append(f"spiral arms ({spi:+.2f}, {'counter-clockwise' if spi > 0 else 'clockwise'} going outward) {about}"
                       + (": vortex / orbit with drift" if process(abs(spi)) else ""))
        elif lin >= 0.8 and cohr >= 0.4:
            angles = ", ".join(f"{d['angle']:.0f}°" for d in o.get("dominant") or [])
            out.append(f"straight structure (linearity {lin:.2f}) at {angles or 'many angles'}: line segments, not curves")
        elif lin <= 0.4 and cohr >= 0.45:
            out.append(f"swirling, curving structure (linearity {lin:.2f}): curl / flow field, not straight lines")
    for pt in ((t.get("convergence") or {}).get("points") or [])[:2]:
        a0, a1 = pt["span"]
        fan = "a full starburst" if a1 - a0 >= 359 else f"a fan over {a0:.0f}°–{a1:.0f}° (screen degrees, ccw)"
        rch = pt["reach"]
        out.append(f"lines converge at ({pt['x']:.0f}, {pt['y']:.0f}): {fan}, at least {pt['rays']} separate rays (bundles merge), "
                   f"reaching {rch['p50']:.0f} px (p90 {rch['p90']:.0f}): draw them from that point (strokes rays: origin, count, span, reach)")
    st = t.get("staves") or {}
    if st.get("systems"):
        sy, n = st["systems"], len(st["systems"])
        out.append(f"{st['count']} five-line staves in {n} system{'s' if n != 1 else ''}, {st['spacing']:g} px between lines: one strokes "
                   f"generator per system, {{\"shape\": \"staff\", \"rect\", \"staves\", \"spacing\", \"bars\"}} from staves.systems (\"notes\" takes "
                   f"the same keys, \"staff\": true draws the staff too); the first: rect {sy[0]['rect']}, staves {sy[0]['staves']}, bars {sy[0]['bars']}")
        if abs(st.get("drift") or 0) >= 0.5:
            out.append(f"staff lines drift {st['drift']:+.1f} px from left to right (the scan's tilt): one item per staff (staves 1) where "
                       "it shows; each rect's top is the staff's at its middle")
    lab, n = p.get("label"), p.get("count")
    cols = p.get("colours") or []
    two = p.get("two_tone") or 0
    if lab == "1-bit" and len(cols) >= 2:
        out.append(f"2 colours ({cols[0]['hex']} / {cols[1]['hex']}): onebit or posterize 2")
    elif two >= 0.9 and len(cols) >= 2 and lab in ("monochrome", "duotone"):
        out.append(f"two tones ({cols[0]['hex']} / {cols[1]['hex']}, {two:.0%}) plus edge blends: draw two-tone and keep the anti-aliasing (threshold with soft > 0, not onebit)")
    elif lab == "monochrome":
        levels = [c for c in cols if c["share"] >= 0.05]
        out.append(f"monochrome: grade saturation 0" + (f"; {len(levels)} flat grey levels: posterize {len(levels)} mono" if len(levels) >= 3 and (p.get("flatness") or 0) >= 0.85 else ""))
    elif lab == "duotone" and p.get("ends"):
        out.append(f"duotone {p['ends'][0]} → {p['ends'][1]}: a two-colour map (threshold or dither with that ink and paper)")
    elif lab == "limited":
        out.append(f"{n} flat colours ({', '.join(c['hex'] for c in cols[:n])}): posterize {n} or a fixed palette, no gradients")
    elif lab == "full":
        cm, cf = p.get("chroma_mean") or 0, p.get("colourfulness") or 0
        out.append(f"full colour ({n} clusters, chroma {cm:.2f}, colourfulness {cf:.0f})" + (": vivid, grade saturation above 1" if cf >= 60 else ""))
    if p.get("exact_colours") and lab not in ("1-bit",) and p["exact_colours"] <= 32:
        out.append(f"indexed palette: {p['exact_colours']} exact colours: quantize to them (no gradients between)")
    if (s.get("line_likeness") or 0) >= 0.6 and s.get("width") and (pg.get("size") or 1) >= 2:
        k = pg["size"]                                     # pixel art: its staircases are drawn, not tremor
        out.append(f"lines ~{s['width']['median'] / k:.1f} art px wide on the {k}-px grid: draw them pixel by pixel, not as strokes")
    elif (s.get("line_likeness") or 0) >= 0.6 and s.get("width"):
        wd, cv = s["width"], s.get("curvature") or {}
        st, turn, wob = cv.get("straight_share") or 0, cv.get("turn_deg_per_px") or 0, cv.get("wobble")
        shape = "straight" if st >= 0.7 else "curvy" if turn >= 1.0 else "gently curving"
        extra = "" if shape == "straight" or wob is None else f" with tremor (wobble {wob:.2f})" if wob >= 0.5 else " (smooth arcs)" if wob < 0.3 else ""
        weight = f", weight varies ({wd['p10']:.1f}–{wd['p90']:.1f}): pressure" if (s.get("width_var") or 0) >= 0.6 else ""
        out.append(f"strokes ~{wd['median']:.1f} px wide, {shape}: strokes width {wd['median']:.1f}{extra}{weight}"
                   f" ({s.get('strokes')} strokes, {s.get('junctions')} junctions)")
    amp, size = gr.get("amplitude"), gr.get("size_px")
    if amp is not None and not t.get("onebit"):
        if amp >= 0.02:
            out.append(f"grain {amp:.3f} at ~{size:.1f} px in flat areas: post.silver (size ~{size:.1f}) or dither")
        elif amp < 0.006 and (p.get("flatness") or 0) >= 0.5 and t["spectrum"]["grain"] < 0.15:
            out.append("clean flat areas, no grain: no silver, no dither")
    if (pg.get("size") or 1) >= 2:
        k, ph = pg["size"], pg.get("phase")
        at = f" starting at ({ph[0]}, {ph[1]})" if ph else ""
        mixed = sorted({r["size"] for r in pg.get("regions") or []})
        more = f"; grids differ by region ({', '.join(f'{s} px' for s in mixed)}, sprites on their own phases: pixel_grid.regions)" \
            if pg.get("regions") else ""
        out.append(f"drawn on a {k}-px grid{at}: draw at 1/{k} size and scale up nearest (post.pixelate size {k}); "
                   f"python tools/pixelgrid.py prints the art pixels{more}")
    sc = t.get("screen")
    if sc:
        alt = ""
        if sc["cell_from"] == "fundamental" and len(sc["angles"]) >= 2:   # the other reading of a dot screen
            a2 = (sc["cell_angle"] + 45 + 45) % 90 - 45
            alt = f"; if the dots sit on the peaks' diagonals: cell {sc['period'] * np.sqrt(2):.2f} angle {np.radians(a2):.2f}"
        out.append(f"regular screen: {sc['cell']:.2f} px cell at {sc['cell_angle']:.0f}° ({sc['cell_from']} peaks {sc['period']:.2f} px at "
                   f"{', '.join(f'{a:.0f}°' for a in sc['angles'])}, power {sc['power']:.2f}): post.halftone cell {sc['cell']:.2f} "
                   f"angle {np.radians(sc['cell_angle']):.2f} (radians){alt} (or an ordered dither / line screen at that period)")
    if lab in ("duotone", "monochrome") and (p.get("chroma_mean") or 0) >= 0.01 and t.get("gradient_stops"):
        out.append(f"tinted tone ramp: [\"gradientMap\", {{\"stops\": gradient_stops}}] ({len(t['gradient_stops'])} stops "
                   f"{t['gradient_stops'][0][1]} → {t['gradient_stops'][-1][1]}) on a grey render")
    mt, ms = t.get("motion_type"), t.get("motion_summary") or {}
    if mt == "translate":                              # (rotate: the whole-image rotation hint above says it)
        out.append(f"motion: translate {ms.get('shift_px_per_frame')} px/frame (scroll)")
    elif mt == "pulse":
        amp = ms.get("pulse_amp") or 0
        how = f"the foreground breathes ±{amp / 2:.0%}" if amp >= 0.15 else "the picture swells and shrinks about its centre"
        out.append(f"motion: pulse ({how}): an lfo on size or level")
    elif mt == "flicker":
        out.append("motion: flicker (frames do not follow on): re-seed per frame, glitch, frame noise")
    elif mt == "flow":
        out.append(f"motion: flow (local drift ~{ms.get('flow_px') or 0:.1f} px/frame): fields, advection, curl")
    return out


# ---------------------------------------------------------------- vibe guess
# Rules of thumb, kept as data. Per vibe: "gate" terms multiply the score (a failed gate leaves `floor` of it),
# "terms" are averaged with their weights. Each term scores 0..1:
#   ("hi", f, (a, b))         0 at or below a, 1 at or above b     ("lo", f, (a, b))   1 at or below a, 0 at or above b
#   ("band", f, (a, b, c, d)) rises over a..b, falls over c..d    ("in", f, [values]) 1 when f is one of them
# A feature the trace lacks scores 0.5 (the rule cannot tell). Features: vibe_features(). `scale` caps a vibe the
# numbers cannot see (letters). Checked against the 77 calibration pieces (family → vibe, docs/vibes.md); the
# hit rate is in the hand-over note, not a promise.
VIBE_RULES = {
    "noir line": {"gate": [("in", "dark", [1], 0.3), ("hi", "line", (0.3, 0.7), 0.35)],
                  "terms": [("lo", "stroke_w", (3, 8), 2), ("lo", "chroma", (0.03, 0.1), 1), ("lo", "fg", (0.12, 0.35), 1),
                            ("lo", "granular", (0.2, 0.5), 0.5), ("hi", "hard", (0.5, 0.8), 0.5)]},
    "paper & ink": {"gate": [("in", "dark", [0], 0.3), ("hi", "line", (0.3, 0.7), 0.35)],
                    "terms": [("lo", "chroma", (0.03, 0.1), 1), ("in", "label", ["monochrome", "1-bit", "duotone"], 1),
                              ("hi", "shading", (0.05, 0.2), 1), ("lo", "fg", (0.15, 0.3), 1), ("lo", "stroke_w", (4, 10), 1),
                              ("band", "hard", (0.4, 0.6, 0.9, 1.01), 0.5), ("hi", "specks", (5, 40), 0.5)]},
    "toner & grit": {"gate": [("in", "dark", [0], 0.5), ("lo", "softness", (0.3, 0.6), 0.5)],
                     "terms": [("hi", "contrast", (0.18, 0.3), 1.5), ("hi", "granular", (0.1, 0.35), 1), ("lo", "flat", (0.85, 0.97), 1),
                               ("hi", "edge_share", (0.03, 0.1), 0.5), ("lo", "line", (0.5, 0.9), 0.5), ("hi", "hard", (0.55, 0.8), 0.5),
                               ("band", "shading", (0.03, 0.06, 0.2, 0.3), 1), ("in", "digital", [0], 1), ("lo", "ramps", (0.2, 0.4), 1),
                               ("hi", "print_screen", (0.03, 0.1), 1)]},
    "1-bit & stipple": {"gate": [("hi", "two_tone", (0.65, 0.85), 0.3), ("lo", "print_screen", (0.04, 0.12), 0.4)],
                        "terms": [("hi", "specks", (20, 80), 1.5), ("hi", "grain", (0.1, 0.3), 1), ("hi", "dots", (0.2, 0.6), 1),
                                  ("lo", "pixel", (1.5, 2.0), 1), ("lo", "chroma", (0.02, 0.06), 0.5), ("hi", "hard", (0.6, 0.9), 0.5),
                                  ("lo", "ramps", (0.2, 0.45), 1)]},
    "pixel craft": {"gate": [("hi", "pixel", (1.5, 2.0), 0.35)],
                    "terms": [("in", "label", ["1-bit", "monochrome", "limited"], 1), ("hi", "hard", (0.8, 0.97), 1),
                              ("lo", "dots", (0.05, 0.2), 1), ("lo", "shading", (0.05, 0.15), 1), ("hi", "two_tone", (0.8, 0.95), 1)]},
    "signal & glitch": {"gate": [("in", "dark", [1], 0.4)],
                        "terms": [("hi", "edge_share", (0.05, 0.15), 1.5), ("hi", "bands", (0.4, 0.75), 2), ("hi", "colourful", (20, 60), 0.5),
                                  ("in", "label", ["full"], 0.5), ("hi", "grain", (0.05, 0.2), 0.5), ("in", "motion", ["flicker", "translate"], 0.5)]},
    "dust & smoke": {"gate": [("in", "dark", [1], 0.35), ("lo", "bands", (0.5, 0.8), 0.5), ("hi", "diffuse", (0.4, 0.8), 0.4)],
                     "terms": [("lo", "line", (0.3, 0.7), 1), ("lo", "hard", (0.5, 0.8), 1.5), ("hi", "granular", (0.15, 0.5), 1),
                               ("lo", "chroma", (0.04, 0.12), 1), ("lo", "edge_share", (0.08, 0.2), 0.5),
                               ("lo", "colourful", (20, 45), 1), ("in", "digital", [0], 0.5)]},
    "colour bloom": {"gate": [("hi", "vivid", (0.35, 0.8), 0.3)],
                     "terms": [("in", "label", ["full", "duotone"], 1), ("hi", "softness", (0.2, 0.6), 1.5), ("hi", "ramps", (0.15, 0.4), 1.5),
                               ("lo", "line", (0.2, 0.5), 1), ("lo", "edge_share", (0.06, 0.15), 1), ("lo", "par", (0.4, 0.7), 0.5)]},
    "chrome & bevel": {"gate": [("in", "dark", [1], 0.4)],
                       "terms": [("hi", "shading", (0.08, 0.15), 1.5), ("hi", "stroke_w", (6, 12), 1), ("lo", "grain", (0.06, 0.15), 1),
                                 ("lo", "granular", (0.1, 0.3), 1), ("band", "fg", (0.03, 0.06, 0.3, 0.5), 0.5),
                                 ("lo", "chroma", (0.06, 0.12), 0.5), ("in", "label", ["duotone", "monochrome"], 1), ("hi", "hard", (0.45, 0.6), 1),
                                 ("in", "digital", [1], 0.75)]},
    "flat editorial": {"gate": [("hi", "flat", (0.85, 0.95), 0.4)],
                       "terms": [("lo", "shading", (0.03, 0.1), 1.5), ("lo", "grain", (0.04, 0.12), 1), ("lo", "specks", (10, 40), 1),
                                 ("lo", "edge_share", (0.04, 0.08), 1), ("lo", "pixel", (1.5, 2.0), 1), ("in", "dark", [0], 1),
                                 ("hi", "hard", (0.6, 0.8), 0.5), ("in", "label", ["1-bit", "monochrome", "limited", "duotone"], 0.5)]},
    "op & warp": {"gate": [("hi", "coh", (0.55, 0.8), 0.4)],
                  "terms": [("in", "label", ["1-bit", "monochrome", "duotone"], 1), ("band", "fg", (0.1, 0.2, 0.5, 0.7), 1),
                            ("hi", "hard", (0.55, 0.8), 0.5), ("lo", "chroma", (0.02, 0.05), 0.5), ("hi", "edge_share", (0.04, 0.1), 1),
                            ("band", "par", (0.1, 0.3, 0.7, 0.9), 0.5), ("hi", "contrast", (0.2, 0.35), 1)]},
    "type as matter": {"scale": 0.75, "gate": [],
                       "terms": [("hi", "hv_both", (0.06, 0.15), 1), ("band", "line", (0.3, 0.5, 1.0, 1.01), 0.5),
                                 ("in", "label", ["1-bit", "monochrome", "limited", "duotone"], 0.5)]},
    "scan & relief": {"gate": [("in", "dark", [0], 0.4), ("lo", "contrast", (0.1, 0.2), 0.3)],
                      "terms": [("lo", "chroma", (0.03, 0.08), 1), ("lo", "hard", (0.45, 0.7), 1), ("hi", "grain_amp", (0.003, 0.015), 0.5),
                                ("in", "digital", [0], 1)]},
}
VIBE_BLIND = "letters (type as matter) and hand-placed pixels (pixel craft) are guessed from texture alone; the eye decides"


def vibe_features(t):
    """the numbers the vibe rules read, flattened from a trace"""
    e, o, p = t.get("edges") or {}, t.get("orientation") or {}, t.get("palette_stats") or {}
    s, gr, pg = t.get("strokes") or {}, t.get("grain") or {}, t.get("pixel_grid") or {}
    rose = o.get("rose")
    horiz = sum(rose[k] for k in (35, 0, 1)) if rose else None
    vert = sum(rose[k] for k in (17, 18, 19)) if rose else None
    blobs = t.get("blobs") or {}
    dots = blobs.get("single_pixel_share")
    size = t.get("size") or [1, 1]
    specks = 1e4 * blobs["count"] / max(size[0] * size[1], 1) if "count" in blobs else None   # ink islands per 10k px²
    grain_s = (t.get("spectrum") or {}).get("grain")
    granular = None if dots is None and grain_s is None else max(dots or 0, (grain_s or 0) * 1.5)
    # colour where there is colour (a glow on white paper is vivid though the mean chroma is low), softness from
    # the soft edges as well as the median (a crisp shape over a soft glow is still soft), gradients from ramps
    vivid = None if not p else max((p.get("colourfulness") or 0) / 60, (p.get("chroma_p95") or 0) / 0.15)
    hard_, soft_, ramps_ = e.get("hardness"), e.get("soft_share"), e.get("ramp_share")
    softness = None if hard_ is None else float(np.clip(max(2 * (soft_ or 0), (0.75 - hard_) / 0.4, 3 * ((ramps_ or 0) - 0.1)), 0, 1))
    # dust and smoke are diffuse: granular, or with soft boundaries (a lit, crisp-edged 3D render is neither)
    diffuse = None if hard_ is None else float(np.clip(max(2 * (granular or 0), 2 * (soft_ or 0), (0.75 - hard_) / 0.4), 0, 1))
    sc = t.get("screen")
    print_screen = (sc["power"] if sc and p.get("label") != "1-bit" else 0.0) if "screen" in t else None   # halftone, not dither
    return {"dark": 1 if t.get("dark_background") else 0, "fg": t.get("foreground_share"), "contrast": (t.get("luma") or {}).get("std"),
            "hard": e.get("hardness"), "edge_share": e.get("edge_share"), "coh": o.get("coherence"), "lin": o.get("linearity"),
            "par": o.get("parallel"), "horiz": horiz, "hv_both": None if rose is None else min(horiz, vert),
            "bands": None if rose is None else max(o.get("parallel") or 0, 2 * horiz),
            "label": p.get("label"), "colours": p.get("count"), "chroma": p.get("chroma_mean"), "colourful": p.get("colourfulness"),
            "flat": p.get("flatness"), "two_tone": p.get("two_tone"), "digital": None if not p else int(p.get("exact_colours") is not None),
            "line": s.get("line_likeness"), "stroke_w": (s.get("width") or {}).get("median"), "shading": s.get("shading"),
            "grain": grain_s, "grain_amp": gr.get("amplitude"), "dots": dots, "granular": granular, "specks": specks,
            "pixel": pg.get("size"), "motion": t.get("motion_type"), "vivid": vivid, "softness": softness,
            "ramps": e.get("ramp_share"), "diffuse": diffuse, "print_screen": print_screen}


def _term(kind, v, arg):
    if v is None:
        return 0.5
    if kind == "in":
        return 1.0 if v in arg else 0.0
    if kind == "hi":
        a, b = arg
        return float(np.clip((v - a) / (b - a), 0, 1))
    if kind == "lo":
        a, b = arg
        return float(np.clip((b - v) / (b - a), 0, 1))
    a, b, c, d = arg                                   # band
    return float(min(np.clip((v - a) / max(b - a, 1e-9), 0, 1), np.clip((d - v) / max(d - c, 1e-9), 0, 1)))


def vibe_scores(t):
    """every vibe's score 0..1 and the terms behind it"""
    f = vibe_features(t)
    scores, why = {}, {}
    for vibe, rule in VIBE_RULES.items():
        got = [(_term(kind, f.get(feat), arg), wt, feat) for kind, feat, arg, wt in rule["terms"]]
        s = sum(m * w for m, w, _ in got) / sum(w for _, w, _ in got)
        for kind, feat, arg, floor in rule["gate"]:
            m = _term(kind, f.get(feat), arg)
            s *= floor + (1 - floor) * m
            got.append((m, 2.0, feat))
        scores[vibe] = s * rule.get("scale", 1.0)
        why[vibe] = got
    return scores, why


def vibe_guess(t):
    """score the 13 vibes with VIBE_RULES → {top: [[vibe, score]] × 3, confidence, basis, blind}. Scores are
    rule agreement 0..1, not probabilities. confidence 'high' (top ≥ 0.7 and 0.15 ahead of the second) was right
    for 39 of 49 calibration pieces; 'low' for 8 of 28: then the top three are candidates and the eye decides."""
    scores, why = vibe_scores(t)
    top = sorted(scores.items(), key=lambda kv: -kv[1])[:3]
    lead = top[0][1] - top[1][1]
    conf = "high" if top[0][1] >= 0.7 and lead >= 0.15 else "low"
    f = vibe_features(t)
    basis, seen = [], set()
    for m, w, feat in sorted(why[top[0][0]], key=lambda x: -x[0] * x[1]):
        if m >= 0.8 and feat not in seen and f.get(feat) is not None:      # the measured values that agreed most
            seen.add(feat)
            v = f[feat]
            basis.append(f"{feat} {v}" if isinstance(v, str) else f"{feat} {v:.3g}")
    return {"top": [[v, round(s, 2)] for v, s in top], "confidence": conf, "basis": basis[:4], "blind": VIBE_BLIND}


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
        targets = [e for e in manifest if e.get("calibration") and (e.get("file") or e.get("preview"))]
    elif a.target and a.target.startswith("arena-"):
        targets = [e for e in manifest if e["id"] == a.target]
    elif a.target:
        t = analyze(a.target); out = Path(a.out or Path(a.target).with_name("trace.json"))
        out.write_text(json.dumps(t, indent=1, default=_js), encoding="utf-8"); print(out); return
    for e in targets:
        d = ROOT / e["dir"]
        try:
            media = e.get("file") or e.get("preview")   # an embed (one frame of a video) has no file, only its preview
            if not media:
                raise FileNotFoundError("no file or preview on disk")
            t = analyze(d / media); t["id"] = e["id"]; t["family"] = e.get("family"); t["role"] = e.get("calibration")
            out = Path(a.out) if a.out and not a.calibration else d / "trace.json"  # -o also for an arena id
            out.write_text(json.dumps(t, indent=1, default=_js), encoding="utf-8")
            print(f"{e['id']:<14} {e.get('family', ''):<17} {t['size']}  frames {t['frames']}  loop {t['loop_est']}  {'; '.join(t['hints'])[:110]}")
        except Exception as ex:
            print(f"{e['id']:<14} failed: {ex}")


if __name__ == "__main__":
    main()
