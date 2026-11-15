"""Combine the Section B research bots' per-reference verdicts into one coverage report.

  python research/feasibility-b/aggregate.py          writes research/feasibility-b/README.md and summary.json
  python research/feasibility-b/aggregate.py --brief  prints progress per bot only

Section B is the UI reference set (collection-ui/); its vocabulary is docs/vibes-b.md. The item files carry the
Section A fields (verdict, expected_score, level, missing…) plus family, vibe, layout, elements, screen, people and
calibration_candidate, and the bots' vocabulary proposals (family_new, vibe_new, a_vibe).
"""
import glob, json, os, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
VERDICTS = ["now", "close", "partly", "not-yet"]
ALIASES = {
    "layout": "layout-grid", "grid-layout": "layout-grid", "text-layout": "layout-grid", "ui-layout": "layout-grid",
    "pixel-font": "bitmap-font", "mono-bitmap-font": "bitmap-font", "bitmap-type": "bitmap-font",
    "readout": "readout-numbers", "numeric-readout": "readout-numbers",
    "hud-symbology": "reticle-ladder", "reticle": "reticle-ladder", "pitch-ladder": "reticle-ladder",
    "crt": "screen-finish", "scanlines": "screen-finish", "crt-finish": "screen-finish", "phosphor-glow": "screen-finish",
    "list-menu": "menu-list", "menu": "menu-list", "selection-highlight": "menu-list",
    "footage": "footage-under-ui", "video-under-ui": "footage-under-ui",
    "hologram": "hologram-glow", "glow-hologram": "hologram-glow",
    "waveform": "waveform-scope", "oscilloscope": "waveform-scope", "spectrum": "waveform-scope",
    "sliders": "slider-panel", "control-panel": "slider-panel",
    "map": "map-graticule", "graticule": "map-graticule",
}


def load():
    slices, want = {}, {}
    for p in sorted(glob.glob(os.path.join(HERE, "slices", "bot-*.json"))):
        s = json.load(open(p, encoding="utf-8"))
        slices[s["bot"]] = s
        for e in s["items"]:
            want[e["id"]] = (s["bot"], e)
    got, bad = {}, []
    for p in sorted(glob.glob(os.path.join(HERE, "items", "arena-*.json"))):
        try:
            d = json.load(open(p, encoding="utf-8"))
            got[d.get("id") or os.path.basename(p)[:-5]] = d
        except Exception as ex:
            bad.append((os.path.basename(p), str(ex)[:80]))
    return slices, want, got, bad


def progress(slices, want, got):
    lines = []
    for b, s in slices.items():
        ids = [e["id"] for e in s["items"]]
        done = sum(1 for i in ids if i in got)
        report = os.path.exists(os.path.join(HERE, f"bot-{b:02d}.md"))
        lines.append(f"bot-{b:02d}  {done:3d}/{len(ids):3d}  {'report' if report else '      '}  {s['label']}")
    return lines


def main():
    slices, want, got, bad = load()
    if "--brief" in sys.argv:
        print("\n".join(progress(slices, want, got)))
        print(f"total {sum(1 for i in want if i in got)}/{len(want)}" + (f"; unreadable: {bad}" if bad else ""))
        return

    rows = []
    for i, (b, e) in want.items():
        d = got.get(i)
        if not d:
            continue
        vibes = d.get("vibe") or ["?"]
        if isinstance(vibes, str):
            vibes = [vibes]
        try:
            score = float(d.get("expected_score"))
        except (TypeError, ValueError):
            score = None
        rows.append({"id": i, "bot": b, "vibe": vibes[0], "vibes": vibes, "kind": e["kind"], "channel": e.get("channel"),
                     "family": d.get("family") or "?", "family_new": d.get("family_new"), "vibe_new": d.get("vibe_new"),
                     "a_vibe": d.get("a_vibe"), "people": bool(d.get("people")), "elements": d.get("elements") or [],
                     "screen": d.get("screen") or [], "calibration": bool(d.get("calibration_candidate")), "why": d.get("why"),
                     "verdict": d.get("verdict"), "score": score, "confidence": d.get("confidence"),
                     "level": d.get("level"), "missing": d.get("missing") or [], "what": d.get("what", ""),
                     "layout": d.get("layout", ""), "blocker": d.get("blocker"), "start_from": d.get("start_from") or []})

    n = len(rows)
    scored = [r["score"] for r in rows if r["score"] is not None]
    mean = sum(scored) / len(scored) if scored else 0
    verdicts = Counter(r["verdict"] for r in rows)
    levels = Counter(r["level"] for r in rows)
    families = Counter(r["family"] for r in rows)
    by_vibe = defaultdict(list)
    for r in rows:
        by_vibe[r["vibe"]].append(r)
    elements = Counter(el for r in rows for el in r["elements"] if isinstance(el, str))
    screens = Counter(s for r in rows for s in r["screen"] if isinstance(s, str))
    people = [r for r in rows if r["people"]]
    alike = [r for r in rows if r["family"] == "a-like"]
    off = [r for r in rows if r["family"] == "off-target"]
    fam_new = Counter((r["family_new"] or "").strip().lower() for r in rows if r["family_new"])
    vibe_new = Counter((r["vibe_new"] or "").strip().lower() for r in rows if r["vibe_new"])

    gaps = defaultdict(lambda: {"items": set(), "points": 0.0, "kinds": Counter(), "vibes": Counter(), "adds": Counter()})
    for r in rows:
        for m in r["missing"]:
            if not isinstance(m, dict):
                continue
            tag = (m.get("tag") or m.get("need") or "?").strip().lower()
            tag = ALIASES.get(tag, tag)
            g = gaps[tag]
            g["items"].add(r["id"])
            try:
                g["points"] += float(m.get("points") or 0)
            except (TypeError, ValueError):
                pass
            g["kinds"][m.get("kind") or "?"] += 1
            g["vibes"][r["vibe"]] += 1
            if m.get("smallest_addition"):
                g["adds"][m["smallest_addition"].strip()] += 1
    ranked = sorted(gaps.items(), key=lambda kv: -kv[1]["points"])

    out = []
    out.append("# Feasibility, Section B: can today's engine make each UI reference?\n")
    out.append(f"Ten research bots judged the UI reference set (`collection-ui/`) against the engine as it is (no builds, no "
               f"GPU; brief in `BRIEF.md`, one file per reference in `items/`, the vocabulary in `docs/vibes-b.md`). "
               f"Judged {n} of {len(want)}. Mean expected score **{mean:.0f}** by eye for a 30-minute build.\n")
    out.append("| verdict | references | share |\n|---|---|---|")
    for v in VERDICTS:
        out.append(f"| {v} | {verdicts.get(v, 0)} | {100 * verdicts.get(v, 0) / max(n, 1):.0f} % |")
    other = n - sum(verdicts.get(v, 0) for v in VERDICTS)
    if other:
        out.append(f"| (other) | {other} | |")
    out.append("")
    out.append("Pyramid level that covers it: " + ", ".join(f"{k} {v}" for k, v in levels.most_common()) + "\n")

    out.append("## By vibe\n")
    out.append("| vibe | references | now | close | partly | not-yet | mean expected | 70+ | calibration candidates |\n|---|---|---|---|---|---|---|---|---|")
    for v, rs in sorted(by_vibe.items(), key=lambda kv: -len(kv[1])):
        c = Counter(r["verdict"] for r in rs)
        sc = [r["score"] for r in rs if r["score"] is not None]
        hi = sum(1 for s in sc if s >= 70)
        cal = sum(1 for r in rs if r["calibration"] and not r["people"])
        out.append(f"| {v} | {len(rs)} | {c.get('now', 0)} | {c.get('close', 0)} | {c.get('partly', 0)} | "
                   f"{c.get('not-yet', 0)} | {sum(sc) / max(len(sc), 1):.0f} | {hi} | {cal} |")
    out.append("")

    out.append("## By family\n")
    out.append("| family | references | mean expected |\n|---|---|---|")
    for f, c in families.most_common():
        sc = [r["score"] for r in rows if r["family"] == f and r["score"] is not None]
        out.append(f"| {f} | {c} | {sum(sc) / max(len(sc), 1):.0f} |")
    out.append("")

    if fam_new or vibe_new:
        out.append("## Vocabulary the bots proposed\n")
        for k, c in fam_new.most_common():
            out.append(f"- family `{k}` ({c})")
        for k, c in vibe_new.most_common():
            out.append(f"- vibe `{k}` ({c})")
        out.append("")

    out.append("## Elements and screens, counted\n")
    out.append("elements: " + ", ".join(f"{k} {c}" for k, c in elements.most_common(30)) + "\n")
    out.append("screens: " + ", ".join(f"{k} {c}" for k, c in screens.most_common(20)) + "\n")

    out.append("## Gaps, ranked by points lost across the set\n")
    out.append("| gap | references | points (sum) | kind | vibes | the smallest addition most named |\n|---|---|---|---|---|---|")
    for tag, g in ranked[:40]:
        kind = ", ".join(k for k, _ in g["kinds"].most_common(2))
        vibes = ", ".join(f"{k} {c}" for k, c in g["vibes"].most_common(3))
        add = (g["adds"].most_common(1)[0][0] if g["adds"] else "")[:140].replace("|", "/")
        out.append(f"| `{tag}` | {len(g['items'])} | {g['points']:.0f} | {kind} | {vibes} | {add} |")
    out.append("")

    out.append("## Calibration candidates (no people), by vibe\n")
    for v, rs in sorted(by_vibe.items(), key=lambda kv: -len(kv[1])):
        cands = sorted((r for r in rs if r["calibration"] and not r["people"]), key=lambda r: -(r["score"] or 0))
        if not cands:
            continue
        out.append(f"**{v}**")
        for r in cands[:8]:
            out.append(f"- `{r['id']}` {r['score'] if r['score'] is not None else '?'}: {(r['why'] or r['what'] or '')[:120]}")
        out.append("")

    ready = sorted((r for r in rows if r["verdict"] in ("now", "close") and r["score"] is not None),
                   key=lambda r: (-r["score"], r["confidence"] != "high"))
    out.append("## Readiest to build\n")
    for r in ready[:25]:
        start = f" (from {', '.join(r['start_from'][:2])})" if r["start_from"] else ""
        out.append(f"- `{r['id']}` {r['vibe']}, {r['score']:.0f}, {r['confidence']}: {r['what'][:110]}{start}")
    out.append("")

    out.append(f"## People ({len(people)}), a-like ({len(alike)}), off-target ({len(off)})\n")
    out.append("people: " + ", ".join(f"`{r['id']}`" for r in people) + "\n")
    out.append("a-like: " + ", ".join(f"`{r['id']}` ({r['a_vibe'] or '?'})" for r in alike) + "\n")
    out.append("off-target: " + ", ".join(f"`{r['id']}`" for r in off) + "\n")

    out.append("## Progress per bot\n")
    out.append("```")
    out.extend(progress(slices, want, got))
    out.append("```")
    if bad:
        out.append(f"\nUnreadable files: {bad}")

    open(os.path.join(HERE, "README.md"), "w", encoding="utf-8").write("\n".join(out) + "\n")
    summary = {"section": "B", "judged": n, "of": len(want), "mean_expected": round(mean, 1), "verdicts": dict(verdicts),
               "levels": dict(levels), "families": dict(families),
               "by_vibe": {v: {"n": len(rs), "mean": round(sum(r["score"] or 0 for r in rs) / max(len(rs), 1), 1),
                               "verdicts": dict(Counter(r["verdict"] for r in rs)),
                               "calibration": [r["id"] for r in rs if r["calibration"] and not r["people"]]} for v, rs in by_vibe.items()},
               "proposed": {"families": dict(fam_new), "vibes": dict(vibe_new)},
               "people": [r["id"] for r in people], "a_like": {r["id"]: r["a_vibe"] for r in alike}, "off_target": [r["id"] for r in off],
               "elements": dict(elements.most_common(40)), "screens": dict(screens.most_common(20)),
               "gaps": [{"tag": t, "items": len(g["items"]), "points": round(g["points"], 1), "kinds": dict(g["kinds"]),
                         "vibes": dict(g["vibes"]), "top_addition": g["adds"].most_common(1)[0][0] if g["adds"] else None} for t, g in ranked]}
    json.dump(summary, open(os.path.join(HERE, "summary.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"judged {n}/{len(want)}, mean expected {mean:.0f}; verdicts {dict(verdicts)}; top gaps: "
          + ", ".join(f"{t} ({len(g['items'])})" for t, g in ranked[:5]))


if __name__ == "__main__":
    main()
