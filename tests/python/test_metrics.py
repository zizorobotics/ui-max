"""Plain-assert tests for the comparer's measures: tools/metrics.py, analyze.py's hints and vibe guess, and
compare.py's deltas. Synthetic numpy images with known answers (a measured width, a blur, an angle).

  python tests/python/test_metrics.py            exit 0 when every test passes (npm test runs it through
                                                 tests/unit/metrics.test.mjs)
  python tests/python/test_metrics.py strokes    only the tests whose name contains 'strokes'

The compare round trip writes two tiny sketch folders into a temporary directory (UIMAX_TEST_TMP to choose it).
"""
import colorsys, json, os, sys, tempfile, time, traceback
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import metrics as M  # noqa: E402

TESTS = []
N = 256
YY, XX = np.mgrid[0:N, 0:N].astype(np.float32)
C = (N - 1) / 2


def test(fn):
    TESTS.append(fn)
    return fn


def near(a, b, tol, what=""):
    assert a is not None and abs(a - b) <= tol, f"{what}: {a} not within {tol} of {b}"


def aa(d, w):
    """anti-aliased coverage of a stroke of width w about the signed distance d (px)"""
    return np.clip(w / 2 - np.abs(d) + 0.5, 0, 1).astype(np.float32)


def stripes(period=8, vertical=False):
    return ((((XX if vertical else YY) // (period // 2)) % 2)).astype(np.float32)


# ---------------------------------------------------------------- edges

@test
def edges_hard_square_vs_blurred():
    sq = np.zeros((N, N), np.float32)
    sq[64:192, 64:192] = 1
    hard, soft = M.edges(sq), M.edges(ndi.gaussian_filter(sq, 3.0))
    assert hard["hardness"] >= 0.95, hard
    assert hard["width_px"] <= 1.0 and hard["blur_px"] <= 0.1, hard
    assert soft["hardness"] <= 0.2, soft
    grow = soft["width_px"] - hard["width_px"]
    assert 2.0 * 3 <= grow <= 2.9 * 3, f"a σ 3 blur should widen the 10–90 % rise by ~2.56σ, got {grow:.2f}"
    near(soft["blur_px"], 3.0, 0.4, "blur σ recovered")
    mid = M.edges(ndi.gaussian_filter(sq, 1.0))
    assert soft["hardness"] < mid["hardness"] < hard["hardness"], (soft["hardness"], mid["hardness"], hard["hardness"])
    assert abs(sum(hard["hist"]) - 1) < 0.01 and hard["hist"][4] >= 0.9


@test
def edges_soft_share_and_ramps():
    sq = np.zeros((N, N), np.float32)
    sq[64:192, 64:192] = 1
    flat = M.edges(sq)
    assert flat["ramp_share"] <= 0.05 and flat["soft_share"] <= 0.05, flat
    glow = np.exp(-((XX - C) ** 2 + (YY - C) ** 2) / (2 * 50.0 ** 2)).astype(np.float32)
    g = M.edges(np.clip(0.5 * sq + 0.5 * glow, 0, 1))      # a crisp square over a glow too gentle to be an edge
    assert g["ramp_share"] >= 0.2 and g["hardness"] >= 0.8, g
    soft = M.edges(ndi.gaussian_filter(sq, 3.0))           # soft edges are counted where there are edges
    assert soft["soft_share"] >= 0.8, soft


@test
def edges_thin_lines_and_blank():
    img = np.zeros((N, N), np.float32)
    img[100, 20:236] = 1                                   # a crisp 1-px line is a hard edge too
    assert M.edges(img)["hardness"] >= 0.95
    blank = M.edges(np.full((N, N), 0.5, np.float32))
    assert blank["hardness"] is None and blank["samples"] == 0


# ---------------------------------------------------------------- orientation

@test
def orientation_stripes_rings_spokes_noise():
    s = M.orientation(stripes())
    assert s["angle"] is not None and min(s["angle"], 180 - s["angle"]) <= 2, s["angle"]
    assert s["linearity"] >= 0.9 and s["parallel"] >= 0.9 and s["coherence"] >= 0.9, s
    v = M.orientation(stripes(vertical=True))
    near(v["angle"], 90, 2, "vertical stripes")
    d = M.orientation((((XX + YY) // 6) % 2).astype(np.float32))
    near(d["angle"], 45, 3, "x + y = const runs up-right on screen (image y points down)")
    r = np.hypot(XX - C, YY - C)
    rings = M.orientation((np.sin(r * 2 * np.pi / 10) > 0).astype(np.float32), centre=(C, C))
    assert rings["tangential"] >= 0.8 and rings["radial"] <= 0.05 and rings["parallel"] <= 0.1, rings
    assert rings["linearity"] < s["linearity"] - 0.15, "rings curve, stripes do not"
    spokes = M.orientation((np.sin(16 * np.arctan2(YY - C, XX - C)) > 0).astype(np.float32))
    assert spokes["radial"] >= 0.8 and spokes["tangential"] <= 0.05 and spokes["linearity"] >= 0.8, spokes
    noise = M.orientation(np.random.default_rng(1).random((N, N)).astype(np.float32))
    assert noise["coherence"] <= 0.35 and noise["parallel"] <= 0.15 and not noise["dominant"], noise
    assert len(s["rose"]) == 36 and abs(sum(s["rose"]) - 1) < 0.01


@test
def orientation_spiral_handedness():
    a, r = np.arctan2(YY - C, XX - C), np.hypot(XX - C, YY - C)
    ccw = M.orientation((np.sin(8 * a + 0.15 * r) > 0).astype(np.float32))   # arms turn counter-clockwise going out
    cw = M.orientation((np.sin(8 * a - 0.15 * r) > 0).astype(np.float32))
    assert ccw["spiral"] >= 0.5 and cw["spiral"] <= -0.5, (ccw["spiral"], cw["spiral"])


# ---------------------------------------------------------------- palette

@test
def palette_two_colours_vs_rainbow():
    two = np.zeros((N, N, 3), np.float32)
    two[:, :N // 2] = [0.1, 0.1, 0.1]
    two[:, N // 2:] = [0.95, 0.9, 0.8]
    rain = np.array([colorsys.hsv_to_rgb(h, 0.9, 0.9) for h in np.linspace(0, 1, N, endpoint=False)], np.float32)
    rain = np.ascontiguousarray(np.broadcast_to(rain[None], (N, N, 3)))
    p2, pr = M.palette_stats(two), M.palette_stats(rain)
    assert p2["count"] == 2 and p2["label"] == "1-bit" and p2["two_tone"] >= 0.99, p2
    assert {c["hex"] for c in p2["colours"]} == {"#1a1a1a", "#f2e6cc"}, p2["colours"]
    assert pr["count"] >= 8 and pr["label"] == "full", pr
    assert pr["chroma_mean"] > 0.15 > 0.03 > p2["chroma_mean"], (pr["chroma_mean"], p2["chroma_mean"])
    assert pr["colourfulness"] > 100 > p2["colourfulness"]
    grey = np.repeat((XX / N)[..., None], 3, 2)
    assert M.palette_stats(grey)["label"] == "monochrome"
    t = (XX / N)[..., None]
    duo = (1 - t) * np.array([0.05, 0.2, 0.75], np.float32) + t * np.array([1.0, 1.0, 1.0], np.float32)
    pd = M.palette_stats(duo.astype(np.float32))
    assert pd["label"] == "duotone" and pd["ends"] is not None, pd
    four = np.zeros((N, N, 3), np.float32)
    for i, col in enumerate(([0.9, 0.1, 0.1], [0.1, 0.6, 0.2], [0.1, 0.2, 0.8], [0.95, 0.85, 0.2])):
        four[:, i * N // 4:(i + 1) * N // 4] = col
    p4 = M.palette_stats(four)
    assert p4["count"] == 4 and p4["label"] == "limited" and p4["exact_colours"] == 4, p4


# ---------------------------------------------------------------- strokes

@test
def strokes_width_2_vs_6():
    for w in (2, 6):
        img = np.zeros((N, N), np.float32)
        for k in range(20, N - 20, 30):
            img[k:k + w, 10:N - 10] = 1
        s = M.strokes(img)
        near(s["width"]["median"], w, 0.5, f"{w}-px lines")
        assert s["line_likeness"] >= 0.8 and s["strokes"] == 8 and s["junctions"] == 0, s
    d = np.abs(((XX - YY) / np.sqrt(2)) % 40 - 20)
    for w in (1.5, 2.4, 4.0):                               # anti-aliased diagonals: coverage width, sub-pixel
        near(M.strokes(aa(d, w))["width"]["median"], w, 0.25, f"anti-aliased {w}-px diagonal")
    light = 1 - aa(d, 3.0)                                  # dark ink on light paper reads the same
    s = M.strokes(light)
    assert s["polarity"] == "dark on light"
    near(s["width"]["median"], 3.0, 0.25, "dark-on-light width")


@test
def strokes_curvature_straight_vs_circles():
    for ang in (7, 30):
        t = np.radians(ang)
        d = ((XX - C) * np.sin(t) - (YY - C) * np.cos(t) + 1000) % 40 - 20
        cv = M.strokes(aa(d, 2.0))["curvature"]
        assert cv["turn_deg_per_px"] <= 0.35 and cv["straight_share"] >= 0.9, (ang, cv)
    yy, xx = np.mgrid[0:400, 0:400].astype(np.float32)
    rr = np.hypot(xx - 200, yy - 200)
    for R in (30, 60):
        s = M.strokes(aa(rr - R, 2.0))
        cv = s["curvature"]
        near(cv["turn_deg_per_px"], np.degrees(1 / R), 0.15 * np.degrees(1 / R), f"circle R {R}")
        assert cv["straight_share"] <= 0.1 and cv["wobble"] is not None and cv["wobble"] <= 0.3, cv
    off = ndi.gaussian_filter1d(np.random.default_rng(0).standard_normal(400), 6) * 8
    d = (yy + off[None, :] + 1000) % 40 - 20
    cv = M.strokes(aa(d, 2.0))["curvature"]
    assert cv["wobble"] is not None and cv["wobble"] >= 0.5, f"tremulous lines should wobble: {cv}"


@test
def strokes_not_lines():
    rng = np.random.default_rng(3)
    stipple = (rng.random((N, N)) > 0.985).astype(np.float32)
    assert M.strokes(stipple)["line_likeness"] <= 0.2
    blobs = (ndi.gaussian_filter(rng.random((N, N)), 6) > 0.5).astype(np.float32)
    assert M.strokes(blobs)["line_likeness"] <= 0.3
    assert M.strokes(np.zeros((N, N), np.float32))["line_likeness"] == 0.0


@test
def thinning_keeps_topology():
    img = np.zeros((64, 64), bool)
    img[10:14, 5:59] = True                                 # a bar
    img[5:59, 30:34] = True                                 # crossed by another
    sk = M.thin(img)
    assert ndi.label(sk, np.ones((3, 3)))[1] == 1, "one connected skeleton"
    assert sk.sum() < img.sum() / 3
    ring = (np.abs(np.hypot(*np.mgrid[-32:32, -32:32]) - 20) < 2.5)
    skr = M.thin(ring)
    assert ndi.label(~skr)[1] == 2, "the ring stays closed (inside and outside stay apart)"


# ---------------------------------------------------------------- grain, pixel grid

@test
def grain_amplitude_and_size():
    rng = np.random.default_rng(5)
    base = np.full((N, N), 0.5, np.float32)
    assert M.grain(base)["amplitude"] == 0
    g = M.grain(base + 0.05 * rng.standard_normal((N, N)).astype(np.float32))
    near(g["amplitude"], 0.05, 0.01, "white grain σ 0.05")
    near(g["size_px"], 1.0, 0.3, "per-pixel grain")
    clump = ndi.gaussian_filter(rng.standard_normal((N, N)), 1.5)
    gc = M.grain(base + 0.1 * (clump / clump.std()).astype(np.float32))
    assert gc["size_px"] >= 2.5, gc
    dots = np.zeros((N, N), np.float32)
    dots[::23, ::29] = 1                                    # a few dots on an empty ground are not grain
    assert M.grain(dots)["amplitude"] <= 0.01


@test
def pixel_grid_upscale():
    rng = np.random.default_rng(2)
    small = (rng.random((40, 40)) > 0.5).astype(np.float32)
    assert M.pixel_grid(small)["size"] == 1
    for k in (2, 3, 4):
        g = M.pixel_grid(np.kron(small, np.ones((k, k), np.float32)))
        assert g["size"] == k and g["phase"] == [0, 0] and g["score"] >= 0.95, g
    shifted = np.roll(np.roll(np.kron(small, np.ones((4, 4), np.float32)), 1, axis=1), 3, axis=0)
    assert M.pixel_grid(shifted)["phase"] == [1, 3]
    # a 3-px house on the left, 4-px props at another phase on the right: the regions tell them apart
    left = np.kron((rng.random((80, 40)) > 0.5).astype(np.float32), np.ones((3, 3), np.float32))     # 240 × 120
    right = np.roll(np.kron((rng.random((60, 30)) > 0.5).astype(np.float32), np.ones((4, 4), np.float32)), 2, axis=1)
    mixed = M.pixel_grid(np.hstack([left, right]))
    kinds = {(r["size"], tuple(r["phase"])) for r in mixed["regions"]}
    assert (3, (0, 0)) in kinds and any(s == 4 and ph[0] in (0, 2) for s, ph in kinds), mixed


@test
def screen_and_gradient_stops():
    n = 400
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    t = np.radians(15)
    u, v = (xx * np.cos(t) - yy * np.sin(t)) / 6.0, (xx * np.sin(t) + yy * np.cos(t)) / 6.0
    dots = (np.hypot(u - np.round(u), v - np.round(v)) < 0.25).astype(np.float32)   # round dots, 6-px cell at 15°
    s = M.screen(dots)
    near(s["cell"], 6.0, 0.2, "dot cell")
    assert abs((s["cell_angle"] - 15 + 90) % 180 - 90) <= 1.5 and s["cell_from"] == "fundamental", s
    assert sorted(round(a) for a in s["angles"]) == [-75, 15], s["angles"]
    assert M.screen(np.random.default_rng(0).random((n, n)).astype(np.float32)) is None     # grain is no screen
    ramp = (XX / N)[..., None] * np.array([1.0, 0.9, 0.6], np.float32) + (1 - XX / N)[..., None] * np.array([0.05, 0.1, 0.4], np.float32)
    st = M.gradient_stops(ramp.astype(np.float32))
    assert len(st) == 8 and all(a[0] < b[0] for a, b in zip(st, st[1:])), st
    assert st[0][1].startswith("#") and int(st[0][1][5:], 16) > int(st[0][1][1:3], 16), "the dark end is the blue one"


@test
def streak_field_names_no_centre():
    import analyze
    rng = np.random.default_rng(6)
    img = np.zeros((240, 320), np.float32)
    for _ in range(140):                                     # a still field of parallel streaks, no centre
        y, x, ln = rng.integers(0, 240), rng.integers(-50, 320), rng.integers(30, 120)
        img[y, max(x, 0):max(min(x + ln, 320), 0)] = 1
    with tempfile.TemporaryDirectory(dir=os.environ.get("UIMAX_TEST_TMP")) as tmp:
        p = Path(tmp) / "streaks.png"
        Image.fromarray((img * 255).astype(np.uint8)).save(p)
        t = analyze.analyze(p)
    hints = " | ".join(t["hints"])
    assert "arm" not in hints and "radial structure" not in hints and "concentric" not in hints, hints
    assert "dominant orientation 0°" in hints, hints


# ---------------------------------------------------------------- analyze: a halftone is print, not stipple

@test
def halftone_is_not_stipple():
    import analyze
    n = 360
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    tone = 0.5 + 0.4 * np.sin(xx / 60) * np.cos(yy / 45)          # a grey picture, screened in round dots
    t = np.radians(45)
    u, v = (xx * np.cos(t) - yy * np.sin(t)) / 5.0, (xx * np.sin(t) + yy * np.cos(t)) / 5.0
    r = np.hypot(u - np.round(u), v - np.round(v))
    scan = np.where(r < 0.55 * np.sqrt(1 - tone), 0.15, 0.93) + np.random.default_rng(1).normal(0, 0.03, (n, n))
    with tempfile.TemporaryDirectory(dir=os.environ.get("UIMAX_TEST_TMP")) as tmp:
        p = Path(tmp) / "halftone.png"
        Image.fromarray((np.clip(scan, 0, 1) * 255).astype(np.uint8)).save(p)
        tr = analyze.analyze(p)
    assert tr["screen"] and abs(tr["screen"]["cell"] - 5.0) <= 0.3, tr["screen"]
    assert tr["vibe_guess"]["top"][0][0] != "1-bit & stipple", tr["vibe_guess"]
    assert "regular screen" in " | ".join(tr["hints"])


# ---------------------------------------------------------------- motion

def _motion(frames):
    g = [f.astype(np.float32) for f in frames]
    h, w = g[0].shape
    return M.motion_type(g, M.motion_pairs(g, w / 2, h / 2), w / 2, h / 2)


@test
def motion_labels():
    n = 128
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    a, r = np.arctan2(yy - n / 2, xx - n / 2), np.hypot(xx - n / 2, yy - n / 2)
    spin = [((np.sin(12 * (a - np.radians(3 * k))) > 0) & (r < 56)).astype(np.float32) for k in range(10)]
    m = _motion(spin)
    assert m["label"] == "rotate", m
    near(abs(m["rot_deg_per_frame"]), 3, 0.6, "spin rate")
    bars = (((xx // 6) % 2) * (np.sin(yy / 9) > -0.3)).astype(np.float32)
    m = _motion([np.roll(bars, 2 * k, axis=1) for k in range(10)])
    assert m["label"] == "translate" and m["shift_px_per_frame"][0] == 2, m
    disc = [(r < 30 + 12 * np.sin(2 * np.pi * k / 16)).astype(np.float32) for k in range(16)]
    assert _motion(disc)["label"] == "pulse"
    rng = np.random.default_rng(4)
    assert _motion([(rng.random((n, n)) > 0.5).astype(np.float32) for _ in range(8)])["label"] == "flicker"
    assert _motion([spin[0]] * 6)["label"] == "still"
    assert M.motion_type([spin[0]])["label"] == "still"


# ---------------------------------------------------------------- analyze: trace keys, hints, vibe guess

@test
def analyze_trace_hints_and_vibes():
    import analyze
    with tempfile.TemporaryDirectory(dir=os.environ.get("UIMAX_TEST_TMP")) as tmp:
        img = np.full((200, 300), 255, np.uint8)
        for k in range(10, 190, 12):
            img[k:k + 2, 15:285] = 0                       # ruled ink lines on paper
        p = Path(tmp) / "ruled.png"
        Image.fromarray(img).save(p)
        t = analyze.analyze(p)
    for key in ("size", "palette", "spectrum", "radial", "blobs", "hints",                     # kept
                "edges", "orientation", "palette_stats", "strokes", "grain", "pixel_grid", "motion_type", "vibe_guess"):
        assert key in t, f"trace lacks {key}"
    hints = " | ".join(t["hints"])
    assert "hard edges" in hints and "dominant orientation 0°" in hints, hints
    assert "2 colours" in hints and "strokes ~2.0 px wide, straight" in hints, hints
    vg = t["vibe_guess"]
    assert len(vg["top"]) == 3 and all(v in analyze.VIBE_RULES for v, _ in vg["top"])
    assert vg["confidence"] in ("high", "low") and t["motion_type"] == "still"
    json.dumps(t, default=analyze._js)                     # the trace serialises
    # a still colour field: a soft violet glow under a dark disc on light paper (arena-2122734's kind). Colour,
    # softness and gradients must reach the guess, and a centred shape alone names no process.
    h, w = 300, 240
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    glow = np.exp(-((xx - 120) ** 2 / (2 * 45.0 ** 2) + (yy - 190) ** 2 / (2 * 70.0 ** 2)))[..., None]
    field = (1 - glow) * np.array([0.95, 0.94, 0.95]) + glow * np.array([0.2, 0.12, 0.75])
    field[np.hypot(xx - 120, yy - 110) < 55] = [0.1, 0.04, 0.08]
    with tempfile.TemporaryDirectory(dir=os.environ.get("UIMAX_TEST_TMP")) as tmp:
        p = Path(tmp) / "field.png"
        Image.fromarray((field * 255).astype(np.uint8)).save(p)
        t = analyze.analyze(p)
    names = [v for v, _ in t["vibe_guess"]["top"]]
    assert "colour bloom" in names and names[0] != "toner & grit", t["vibe_guess"]
    hints = " | ".join(t["hints"])
    for process in ("rotating-spray", "ring emitters", "vortex", "emit or draw along radii"):
        assert process not in hints, f"a still centred shape named a process: {hints}"
    assert "smooth gradients" in hints, hints


# ---------------------------------------------------------------- compare: a round trip with deltas

def _sketch(root, name, frames):
    d = root / name
    (d / "renders").mkdir(parents=True)
    (d / "piece.json").write_text(json.dumps({"name": name, "ref": "../ref.png"}), encoding="utf-8")
    for i, f in enumerate(frames):
        Image.fromarray(f).save(d / "renders" / f"frame_{i:03d}.png")
    return d


@test
def compare_round_trip_deltas():
    import compare
    h, w = 160, 200
    ref = np.full((h, w, 3), 245, np.uint8)
    for k in range(12, h - 12, 14):
        ref[k:k + 2, 12:w - 12] = 20                       # thin, hard, grey ink lines
    thick = np.full((h, w), 1.0, np.float32)
    for k in range(12, h - 12, 14):
        thick[k - 1:k + 3, 12:w - 12] = 0                  # 4 px instead of 2
    thick = ndi.gaussian_filter(thick, 1.2)                 # and soft
    ink, paper = np.array([0.55, 0.05, 0.04]), np.array([0.96, 0.96, 0.96])   # and dark red, not grey
    bad = ((ink + (paper - ink) * thick[..., None]) * 255).astype(np.uint8)
    with tempfile.TemporaryDirectory(dir=os.environ.get("UIMAX_TEST_TMP")) as tmp:
        root = Path(tmp)
        Image.fromarray(ref).save(root / "ref.png")
        good = compare.run(_sketch(root, "good", [ref] * 3))
        worse = compare.run(_sketch(root, "bad", [bad] * 3))
        assert (root / "bad" / "renders" / "compare.png").exists() and (root / "bad" / "renders" / "metrics.json").exists()
        saved = json.loads((root / "bad" / "renders" / "metrics.json").read_text(encoding="utf-8"))
    assert good["overall"] >= 0.95 and good["deltas"] == [], (good["overall"], good["deltas"])
    assert worse["overall"] < good["overall"] - 0.1, worse["overall"]
    for key in ("ink", "cover", "detail", "scale", "radial", "layout", "palette",                  # kept
                "edges", "orientation", "colour", "strokes", "fg", "region", "weights", "measures", "deltas"):
        assert key in saved, f"metrics.json lacks {key}"
    assert len(saved["region"]["de"]) == 8 and len(saved["region"]["de"][0]) == 8
    said = " | ".join(worse["deltas"])
    import re
    fac = re.search(r"thicker \([\d.]+ vs [\d.]+ px\) → width ×([\d.]+)", said)
    assert fac and 0.4 <= float(fac.group(1)) <= 0.6, f"4-px strokes against 2-px ones: width ×~0.5 | {said}"
    assert "ours softer" in said and "less blur" in said, said
    assert "too much ink → set the stroke width first" in said, said     # line work: width before count
    assert "grain" not in said, said                                         # blurred lines are not grain
    assert "ours coloured" in said and "grade saturation 0" in said, said
    assert "pixel grid" not in said, said


@test
def compare_region_map_sees_shape():
    import compare
    h = w = 240
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    def pic(mask, seed=None):
        on = mask if seed is None else mask & (np.random.default_rng(seed).random(mask.shape) < 0.5)
        return (np.repeat(np.where(on, 0.9, 0.08)[..., None], 3, 2) * 255).astype(np.uint8)

    cyl = (np.abs(xx - 120) < 40) & (yy > 40) & (yy < 200)
    cone = (np.abs(xx - 120) < 40 * (yy - 40) / 160 + 2) & (yy > 40) & (yy < 200)
    disc = np.hypot(xx - 120, yy - 120) < 60
    with tempfile.TemporaryDirectory(dir=os.environ.get("UIMAX_TEST_TMP")) as tmp:
        root = Path(tmp)
        runs = {}
        for name, ref, ours in (("cone", pic(cyl), pic(cone)), ("dots", pic(disc, 1), pic(disc, 2))):
            d = root / name
            (d / "renders").mkdir(parents=True)
            Image.fromarray(ref).save(d / "ref.png")
            for i in range(3):
                Image.fromarray(ours).save(d / "renders" / f"frame_{i:03d}.png")
            (d / "piece.json").write_text(json.dumps({"name": name, "ref": "ref.png"}), encoding="utf-8")
            runs[name] = compare.run(d, draw=(name == "cone"))
    cone_r, dots_r = runs["cone"], runs["dots"]
    assert cone_r["region"]["sim"] <= 0.2 and dots_r["region"]["sim"] >= 0.8, (cone_r["region"]["sim"], dots_r["region"]["sim"])
    said = " | ".join(cone_r["deltas"])
    assert "top-centre (" in said and "shape or placement differs here" in said, said
    assert "ours darker" in said, "the cone is narrower than the cylinder at the top: darker there"
    assert not any("differs here" in t for t in dots_r["deltas"]), dots_r["deltas"]    # re-seeded dots look the same
    assert cone_r["overall"] < dots_r["overall"] - 0.15, (cone_r["overall"], dots_r["overall"])


@test
def compare_flat_render_and_conditional_weights():
    import compare
    rng = np.random.default_rng(8)
    streaks = np.full((160, 200), 0.05, np.float32)
    for _ in range(90):                                      # a centreless streak field
        y, x, ln = rng.integers(0, 160), rng.integers(-40, 200), rng.integers(20, 90)
        streaks[y, max(x, 0):max(min(x + ln, 200), 0)] = 0.9
    ref = (np.repeat(streaks[..., None], 3, 2) * 255).astype(np.uint8)
    flat = np.zeros((160, 200, 3), np.uint8)                 # a black capture
    with tempfile.TemporaryDirectory(dir=os.environ.get("UIMAX_TEST_TMP")) as tmp:
        d = Path(tmp) / "flat"
        (d / "renders").mkdir(parents=True)
        Image.fromarray(ref).save(d / "ref.png")
        for i in range(2):
            Image.fromarray(flat).save(d / "renders" / f"frame_{i:03d}.png")
        (d / "piece.json").write_text(json.dumps({"name": "flat", "ref": "ref.png"}), encoding="utf-8")
        r = compare.run(d)
        assert (d / "renders" / "metrics.json").exists() and (d / "renders" / "compare.png").exists()
    assert r["deltas"][0].startswith("your render is one colour (#000000)"), r["deltas"]
    assert r["weights"]["radial"] <= 0.2 and r["weights"]["layout"] <= 0.2, r["weights"]   # no centre, no figure


# ---------------------------------------------------------------- run

# ---------------------------------------------------------------- convergence

def _segment_ink(ox, oy, angles_deg, lengths, width=1.2):
    """dark rays on white paper from (ox, oy); angles are screen degrees (0 right, ccw)"""
    ink = np.zeros((N, N), np.float32)
    for a, L in zip(angles_deg, lengths):
        ux, uy = np.cos(np.radians(a)), -np.sin(np.radians(a))
        t = np.clip((XX - ox) * ux + (YY - oy) * uy, 0, L)
        d = np.hypot(XX - (ox + t * ux), YY - (oy + t * uy))
        ink = np.maximum(ink, aa(d, width))
    return ink


@test
def convergence_finds_a_fan_and_not_staves_or_rings():
    rng = np.random.default_rng(3)
    angles = np.linspace(10, 120, 30)
    lengths = rng.uniform(90, 170, 30)
    fan = _segment_ink(60, 140, angles, lengths)
    staves = np.zeros((N, N), np.float32)
    for k in range(5):
        staves[220 + 4 * k, 10:246] = 1
    img = 1 - np.maximum(fan, staves)
    c = M.convergence(img)
    assert c and c["points"], c
    p = c["points"][0]
    near(p["x"], 60, 3, "fan origin x")
    near(p["y"], 140, 3, "fan origin y")
    assert 20 <= p["rays"] <= 34, p
    near(p["span"][0], 10, 8, "span start")
    near(p["span"][1], 120, 8, "span end")
    def visible(a, L):                                     # the ray as far as it stays inside the frame
        ux, uy = np.cos(np.radians(a)), -np.sin(np.radians(a))
        exits = [t for t in ((N - 1 - 60) / ux if ux > 0 else -60 / ux if ux < 0 else np.inf,
                             (N - 1 - 140) / uy if uy > 0 else -140 / uy if uy < 0 else np.inf) if t > 0]
        return min([L] + exits)
    seen = np.percentile([visible(a, L) for a, L in zip(angles, lengths)], 90)
    near(p["reach"]["p90"], float(seen), 0.15 * float(seen), "reach p90 (inside the frame)")
    assert M.convergence(1 - staves) is None, "parallel staff lines converge nowhere"
    r = np.hypot(XX - C, YY - C)
    rings = np.zeros((N, N), np.float32)
    for R in range(20, 120, 12):
        rings = np.maximum(rings, aa(r - R, 1.2))
    assert M.convergence(1 - rings) is None, "rings converge nowhere"


# ---------------------------------------------------------------- staves

def _score():
    """a synthetic score page (darkness 0..1, H × W) and what is on it: systems side by side, one under them that drifts,
    a tiny staff of 1 px lines 2 px apart, note heads and stems on the staves, rays crossing a system, and two decoys: nine
    ruled lines and a four-line group"""
    H, W = 360, 520
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    ink = np.zeros((H, W), np.float32)

    def hline(x0, x1, yc, w=1.0, slope=0.0):
        cx = np.clip(np.minimum(xs + 1, x1) - np.maximum(xs, x0), 0, 1)
        y = yc + slope * (xs + 0.5 - x0)
        ink[:] = np.maximum(ink, 0.84 * cx * np.clip(np.minimum(ys + 1, y + w / 2) - np.maximum(ys, y - w / 2), 0, 1))

    def vline(xc, y0, y1, w=1.2):
        cy = np.clip(np.minimum(ys + 1, y1) - np.maximum(ys, y0), 0, 1)
        ink[:] = np.maximum(ink, 0.84 * cy * np.clip(np.minimum(xs + 1, xc + w / 2) - np.maximum(xs, xc - w / 2), 0, 1))

    def staff(x0, x1, top, s, w=1.0, slope=0.0):
        for k in range(5):
            hline(x0, x1, top + k * s, w, slope)

    rng = np.random.default_rng(5)
    systems = [dict(x=(30, 230), tops=[40.5, 80.5, 120.5], s=6, bars=[30.5, 90.5, 160.5, 229.5]),
               dict(x=(270, 490), tops=[40.5, 80.5], s=6, bars=[270.5, 380.5, 489.5]),
               dict(x=(30, 490), tops=[200.5], s=8, bars=[30.5, 489.5], slope=1.2 / 460),
               dict(x=(30, 250), tops=[260.5], s=2, bars=[30.5, 249.5], w=1.0)]
    for sy in systems:
        x0, x1 = sy["x"]
        for top in sy["tops"]:
            staff(x0, x1, top, sy["s"], sy.get("w", 1.0), sy.get("slope", 0.0))
        bot = sy["tops"][-1] + 4 * sy["s"]
        for b in sy["bars"]:
            off = sy.get("slope", 0.0) * (b - x0)
            vline(b, sy["tops"][0] - 0.5 + off, bot + 0.5 + off)
        if sy["s"] >= 6:                                   # notes: heads on lines and spaces, stems up
            for top in sy["tops"]:
                for nx in rng.uniform(x0 + 12, x1 - 12, 7):
                    if any(abs(nx - b) < 6 for b in sy["bars"]):
                        continue
                    ny = top + sy["s"] * rng.integers(0, 9) / 2
                    head = ((xs + 0.5 - nx) / 3.4) ** 2 + ((ys + 0.5 - ny) / 2.4) ** 2
                    ink[:] = np.maximum(ink, 0.84 * np.clip((1.15 - head) * 3, 0, 1))
                    vline(nx + 3.0, ny - 3.5 * sy["s"], ny, 1.0)
    for k in range(6):                                     # rays crossing the first system
        hline(0, 240, 10 + 25 * k, 1.2, slope=0.35 + 0.05 * k)
    for k in range(9):                                     # ruled lines: not a staff
        hline(300, 480, 300.5 + 5 * k)
    for k in range(4):                                     # four lines: not a staff
        hline(30, 200, 310.5 + 6 * k)
    return (0.94 - ink).astype(np.float32), systems


@test
def staves_fit_combs_systems_and_bars():
    import analyze
    img, truth = _score()
    st = M.staves(img)
    assert st, "no staves found"
    got = st["systems"]
    assert st["count"] == 7 and len(got) == 4, [(g["rect"], g["staves"]) for g in got]
    for want in truth:
        g = next((g for g in got if abs(g["rect"][1] - want["tops"][0]) < 1 and abs(g["rect"][0] - (want["x"][0] + 0.5)) < 2), None)
        assert g, f"no system at x {want['x']}, top {want['tops'][0]}: {[g['rect'] for g in got]}"
        s, n = want["s"], len(want["tops"])
        x0, x1 = want["x"][0] + 0.5, want["x"][1] - 0.5
        rect = [x0, want["tops"][0], x1 - x0, want["tops"][-1] + 4 * s - want["tops"][0]]
        drift = want.get("slope", 0.0) * (x1 - x0)
        mid = (x0 + x1) / 2 - want["x"][0]
        rect[1] += want.get("slope", 0.0) * mid                 # the reported top is the staff's at its middle
        assert g["staves"] == n and abs(g["spacing"] - s) < 0.1, (g, want)
        assert all(abs(a - b) < tol for a, b, tol in zip(g["rect"], rect, (0.6, 0.35, 1.2, 0.5))), f"rect {g['rect']} want {[round(v, 2) for v in rect]}"
        assert len(g["bars"]) == len(want["bars"]) and all(abs(a - b) < 0.6 for a, b in zip(g["bars"], want["bars"])), f"bars {g['bars']} want {want['bars']}"
        near(g["drift"], drift, 0.4, f"drift of the system at {want['x']}")
    assert not any(290 <= g["rect"][1] <= 345 for g in got), "ruled lines or a four-line group read as a staff"
    # nothing to find: a blank page, ruled paper
    assert M.staves(np.full((200, 300), 0.94, np.float32)) is None
    ruled = np.full((200, 300), 0.94, np.float32)
    ruled[10:190:8, 10:290] = 0.2
    assert M.staves(ruled) is None, "ruled paper is not a staff"
    # the trace says it in the staff generator's words
    hint = " | ".join(analyze.measure_hints({"staves": st}))
    assert "7 five-line staves in 4 systems" in hint and '"shape": "staff"' in hint and "staves.systems" in hint, hint


@test
def boxes_measure_marks_and_edges_to_a_fraction_of_a_pixel():
    import boxes as B
    ys, xs = np.mgrid[0:40, 0:64].astype(np.float32)

    def area(x0, y0, x1, y1):            # each pixel's exact overlap with a rectangle
        return np.clip(np.minimum(xs + 1, x1) - np.maximum(xs, x0), 0, 1) * np.clip(np.minimum(ys + 1, y1) - np.maximum(ys, y0), 0, 1)
    cov = np.maximum(area(10.3, 5.5, 30.7, 20.25), area(40.6, 8.2, 52.4, 31.8))
    g = (0.94 - cov * 0.88).astype(np.float32)                 # dark ink on light paper, as a 2D tool composites it
    ms = B.boxes(g, dark=True)
    assert len(ms) == 2, ms
    for got, want in zip([m["box"] for m in ms], [[10.3, 5.5, 30.7, 20.25], [40.6, 8.2, 52.4, 31.8]]):
        assert max(abs(a - b) for a, b in zip(got, want)) < 0.1, (got, want)
    cr = B.crossings(g[12], 0)
    assert [d for _, d in cr] == ["D", "L", "D", "L"], cr
    near(cr[0][0], 10.3, 0.15, "the left edge of the first block")
    near(cr[1][0], 30.7, 0.15, "its right edge")
    lt = B.boxes(1 - g, dark=False)
    assert len(lt) == 2 and abs(lt[0]["box"][0] - 10.3) < 0.1, lt


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    only = sys.argv[1] if len(sys.argv) > 1 else ""
    failed = 0
    for fn in TESTS:
        if only not in fn.__name__:
            continue
        t0 = time.time()
        try:
            fn()
            print(f"ok    {fn.__name__}  ({time.time() - t0:.1f}s)")
        except Exception:
            failed += 1
            print(f"FAIL  {fn.__name__}")
            traceback.print_exc()
    print(f"{'all passed' if not failed else f'{failed} failed'}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
