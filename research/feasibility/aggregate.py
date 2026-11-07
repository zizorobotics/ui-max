"""Combine the research bots' per-reference verdicts into one coverage report.

  python research/feasibility/aggregate.py          writes research/feasibility/README.md and summary.json
  python research/feasibility/aggregate.py --brief  prints progress per bot only
"""
import glob, json, os, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
VERDICTS = ["now", "close", "partly", "not-yet"]

# Bots coined their own tags; these name the same need. One tracer that turns a region of the reference into strokes
# or shapes (as hand.py does for handwriting and pixelgrid.py for pixel art) answers every tag mapped to it.
TRACE = "trace-to-strokes"
ALIASES = {
    "line-tracing": TRACE, "line-art-vectorize": TRACE, "line-art-trace": TRACE, "line-art-capture": TRACE,
    "figure-drawing": TRACE, "silhouette-trace": TRACE, "drawn-illustration": TRACE, "shape-transcription": TRACE,
    "vector-trace": TRACE, "flat-vector-trace": TRACE, "engraving-figure": TRACE, "tone-trace": TRACE,
    "region-trace": TRACE, "shape-tracing": TRACE, "traced-mask": TRACE, "ornament-engraving": TRACE,
    "iso-drawing": TRACE,
    "dot-matrix-font": "typeface-missing",
    "ocr-labels": "page-of-text",
    "gan-imagery": "photo-content",
    "macpaint-patterns": "pattern-fills", "shape-pattern-fill": "pattern-fills",
    "datamosh": "frame-history", "time-displacement": "frame-history",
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
        except Exception as ex:  # a half-written or broken file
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
        vibe = (d.get("vibe") or e["idea"].get("vibe") or ["?"])[0]
        try:
            score = float(d.get("expected_score"))
        except (TypeError, ValueError):
            score = None
        rows.append({"id": i, "bot": b, "vibe": vibe, "kind": e["kind"], "family": e["family"],
                     "verdict": d.get("verdict"), "score": score, "confidence": d.get("confidence"),
                     "level": d.get("level"), "missing": d.get("missing") or [], "what": d.get("what", ""),
                     "blocker": d.get("blocker"), "start_from": d.get("start_from") or []})

    n = len(rows)
    scored = [r["score"] for r in rows if r["score"] is not None]
    mean = sum(scored) / len(scored) if scored else 0
    verdicts = Counter(r["verdict"] for r in rows)
    levels = Counter(r["level"] for r in rows)

    by_vibe = defaultdict(list)
    for r in rows:
        by_vibe[r["vibe"]].append(r)

    gaps = defaultdict(lambda: {"items": set(), "points": 0.0, "kinds": Counter(), "vibes": Counter(),
                                "needs": Counter(), "adds": Counter()})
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
            if m.get("need"):
                g["needs"][m["need"].strip()] += 1
            if m.get("smallest_addition"):
                g["adds"][m["smallest_addition"].strip()] += 1
    ranked = sorted(gaps.items(), key=lambda kv: -kv[1]["points"])

    out = []
    out.append("# Feasibility: can today's engine make each reference?\n")
    out.append(f"Ten research bots judged the collection's on-target references against the engine as it is (no builds, no "
               f"GPU; brief in `BRIEF.md`, one file per reference in `items/`). Judged {n} of {len(want)}. "
               f"Mean expected score **{mean:.0f}** by eye for a 30-minute build. What to do about it: `FINDINGS.md`.\n")
    out.append("| verdict | references | share |\n|---|---|---|")
    for v in VERDICTS:
        out.append(f"| {v} | {verdicts.get(v, 0)} | {100 * verdicts.get(v, 0) / max(n, 1):.0f} % |")
    other = n - sum(verdicts.get(v, 0) for v in VERDICTS)
    if other:
        out.append(f"| (other) | {other} | |")
    out.append("")
    out.append("Pyramid level that covers it: " + ", ".join(f"{k} {v}" for k, v in levels.most_common()) + "\n")

    out.append("## By vibe\n")
    out.append("| vibe | references | now | close | partly | not-yet | mean expected | 70+ |\n|---|---|---|---|---|---|---|---|")
    for v, rs in sorted(by_vibe.items(), key=lambda kv: -len(kv[1])):
        c = Counter(r["verdict"] for r in rs)
        sc = [r["score"] for r in rs if r["score"] is not None]
        hi = sum(1 for s in sc if s >= 70)
        out.append(f"| {v} | {len(rs)} | {c.get('now', 0)} | {c.get('close', 0)} | {c.get('partly', 0)} | "
                   f"{c.get('not-yet', 0)} | {sum(sc) / max(len(sc), 1):.0f} | {hi} |")
    out.append("")

    out.append("## Gaps, ranked by points lost across the collection\n")
    out.append("| gap | references | points (sum) | kind | vibes | the smallest addition most named |\n|---|---|---|---|---|---|")
    for tag, g in ranked[:40]:
        kind = ", ".join(k for k, _ in g["kinds"].most_common(2))
        vibes = ", ".join(f"{k} {c}" for k, c in g["vibes"].most_common(3))
        add = (g["adds"].most_common(1)[0][0] if g["adds"] else "")[:140].replace("|", "/")
        out.append(f"| `{tag}` | {len(g['items'])} | {g['points']:.0f} | {kind} | {vibes} | {add} |")
    out.append("")

    ready = sorted((r for r in rows if r["verdict"] == "now" and r["score"] is not None),
                   key=lambda r: (-r["score"], r["confidence"] != "high"))
    out.append("## Ready to build first\n")
    for r in ready[:25]:
        start = f" (from {', '.join(r['start_from'][:2])})" if r["start_from"] else ""
        out.append(f"- `{r['id']}` {r['vibe']}, {r['score']:.0f}, {r['confidence']}: {r['what'][:110]}{start}")
    out.append("")

    hard = [r for r in rows if r["verdict"] == "not-yet"]
    out.append(f"## Not yet ({len(hard)})\n")
    for r in sorted(hard, key=lambda r: r["score"] if r["score"] is not None else 0)[:40]:
        out.append(f"- `{r['id']}` {r['vibe']}, {r['score'] if r['score'] is not None else '?'}: "
                   f"{(r['blocker'] or r['what'] or '')[:130]}")
    out.append("")

    out.append("## Progress per bot\n")
    out.append("```")
    out.extend(progress(slices, want, got))
    out.append("```")
    if bad:
        out.append(f"\nUnreadable files: {bad}")

    open(os.path.join(HERE, "README.md"), "w", encoding="utf-8").write("\n".join(out) + "\n")
    summary = {"judged": n, "of": len(want), "mean_expected": round(mean, 1), "verdicts": dict(verdicts),
               "levels": dict(levels),
               "by_vibe": {v: {"n": len(rs), "mean": round(sum(r["score"] or 0 for r in rs) / max(len(rs), 1), 1),
                               "verdicts": dict(Counter(r["verdict"] for r in rs))} for v, rs in by_vibe.items()},
               "gaps": [{"tag": t, "items": len(g["items"]), "points": round(g["points"], 1),
                         "kinds": dict(g["kinds"]), "vibes": dict(g["vibes"]),
                         "top_addition": g["adds"].most_common(1)[0][0] if g["adds"] else None} for t, g in ranked]}
    json.dump(summary, open(os.path.join(HERE, "summary.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"judged {n}/{len(want)}, mean expected {mean:.0f}; verdicts {dict(verdicts)}; top gaps: "
          + ", ".join(f"{t} ({len(g['items'])})" for t, g in ranked[:5]))


if __name__ == "__main__":
    main()
