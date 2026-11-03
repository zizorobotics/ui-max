"""Selective deepening: stage candidates from chosen channels, review them by eye, accept the picks.

  python scraper/review.py stage <slug> [<slug> ...] [--per-channel 80]
  python scraper/review.py grids
  python scraper/review.py accept <picks.json>

stage   lists every block in each channel and keeps the image / gif / video / embed blocks not seen
        before (no links: on Are.na those are mostly site screenshots). It samples them evenly across
        the channel's whole history, downloads Are.na's ~400px thumb, and drops near-duplicates of
        the collection or of each other. Candidates go to collection/_staging/.
grids   one numbered contact sheet per channel: what we already have from it on top (grey, HAVE),
        candidates below. A candidate that resembles something we have is numbered in amber.
accept  picks.json = {"<channel>": {"<number>": "<family>", ...}, ...}. Picked blocks are collected in
        full (file, frames, palette, family). Everything else staged from those channels is remembered
        as passed over, so it never comes back. Which number was which block is kept in
        collection/arena/_review_log.json; the staging folders are then cleared.
Staging a second batch from a channel numbers from 0 again, so a log entry describes the latest batch.
"""
import argparse, json, shutil, sys
from pathlib import Path
from types import SimpleNamespace
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import arena, store
from store import EXT, analyze, download, hash_distance, write_meta

STAGE = store.COLL / "_staging"
SIMILAR = 10  # hash distance under which a candidate is flagged as resembling something we have
AMBER, GREEN, GREY = "#ffb347", "#7dff8a", "#777777"


def load_candidates():
    f = STAGE / "candidates.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def save_candidates(c):
    STAGE.mkdir(parents=True, exist_ok=True)
    (STAGE / "candidates.json").write_text(json.dumps(c, indent=1, ensure_ascii=False), encoding="utf-8")


def collection_state():
    m = store.load_manifest()
    rejected = arena.side_file("_rejected.json", {})
    hashes = {e["id"]: e["hash"] for e in m["items"] if e.get("hash")}
    return m, rejected, hashes


# --- stage ------------------------------------------------------------------

def all_blocks(slug):
    out, page = [], 1
    while True:
        bl = arena.api(f"/channels/{slug}/contents", page=page, per=arena.PER).get("contents") or []
        out += bl
        if len(bl) < arena.PER:
            return out
        page += 1


def stage(args):
    m, rejected, hashes = collection_state()
    known = {e["id"] for e in m["items"]}
    cands = load_candidates()
    staged_hashes = [c["hash"] for cs in cands.values() for c in cs]

    for slug in args.channels:
        blocks = all_blocks(slug)
        pool = [b for b in blocks
                if arena.is_visual(b) and (b.get("image") or {}).get("thumb")
                and f"arena-{b['id']}" not in known and f"arena-{b['id']}" not in rejected]
        n = args.per_channel
        if len(pool) > n:  # evenly across the channel's whole history, not just its oldest blocks
            pool = [pool[round(i * (len(pool) - 1) / (n - 1))] for i in range(n)]
        d = STAGE / slug
        d.mkdir(parents=True, exist_ok=True)
        got, dups = [], 0
        for b in pool:
            img = b["image"]
            p = download(img["thumb"]["url"], d / f"{b['id']}{EXT.get(img.get('content_type'), '.jpg')}", 25)
            if not p:
                continue
            h = analyze(p).get("hash")
            if not h:
                p.unlink()
                continue
            if any(hash_distance(h, x) <= arena.QUALITY["dup_bits"] for x in list(hashes.values()) + staged_hashes):
                p.unlink()
                rejected[f"arena-{b['id']}"] = {"reason": "duplicate", "channel": slug}
                dups += 1
                continue
            near_id, near = min(((i, hash_distance(h, x)) for i, x in hashes.items()), key=lambda t: t[1],
                                default=(None, 64))
            got.append({"n": len(got), "id": b["id"], "title": b.get("title") or "", "thumb": p.name,
                        "hash": h, "nearest": near, "nearest_id": near_id, "block": b})
            staged_hashes.append(h)
        cands[slug] = got
        print(f"{slug}: {len(blocks)} blocks, {len(got)} candidates staged, {dups} duplicates dropped")
        save_candidates(cands)
    arena.save_side_file("_rejected.json", rejected)


# --- grids ------------------------------------------------------------------

def tile(path, T):
    try:
        im = Image.open(path)
        im.seek(0)
        im = im.convert("RGB")
        im.thumbnail((T - 6, T - 6))
        return im
    except Exception:
        return None


def have_thumb(e):
    folder = store.ROOT / e["dir"]
    if e.get("frames"):
        fr = sorted((folder / "frames").glob("*.png"))
        if fr:
            return fr[len(fr) // 2]
    return folder / (e.get("file") or e.get("preview") or "-")


def grids(args):
    m = store.load_manifest()
    f = ImageFont.truetype("C:/Windows/Fonts/consolab.ttf", 15)
    T, COLS, PER_IMG = 170, 8, 64
    out = STAGE / "_grids"
    out.mkdir(parents=True, exist_ok=True)
    for slug, cs in load_candidates().items():
        have = [e for e in m["items"] if slug in e["channels"] and e.get("family") != "off-target"]
        tiles = [("HAVE", have_thumb(e), GREY) for e in have]
        tiles += [(str(c["n"]), STAGE / slug / c["thumb"], AMBER if c["nearest"] <= SIMILAR else GREEN) for c in cs]
        for part, s in enumerate(range(0, len(tiles), PER_IMG)):
            chunk = tiles[s:s + PER_IMG]
            rows = (len(chunk) + COLS - 1) // COLS
            img = Image.new("RGB", (COLS * T, rows * T), "#1a1a1a")
            dr = ImageDraw.Draw(img)
            for i, (label, p, col) in enumerate(chunk):
                x, y = (i % COLS) * T, (i // COLS) * T
                t = tile(p, T)
                if t:
                    if label == "HAVE":
                        t = Image.blend(t, Image.new("RGB", t.size, "#1a1a1a"), 0.35)
                    img.paste(t, (x + (T - t.width) // 2, y + (T - t.height) // 2))
                dr.rectangle([x, y, x + 9 * len(label) + 6, y + 18], fill="#000")
                dr.text((x + 3, y + 1), label, font=f, fill=col)
            p = out / f"{slug}_{part}.png"
            img.save(p)
            print(p)


# --- accept -----------------------------------------------------------------

def accept(args):
    picks = json.loads(Path(args.picks).read_text(encoding="utf-8"))
    m, rejected, hashes = collection_state()
    hashes = list(hashes.values())
    cands = load_candidates()
    opts = SimpleNamespace(max_mb=25, every=1.0, videos=False, tag_list=[], keep_all=False)
    # keep which number was which block, so picks can be revised after staging is cleared
    log = arena.side_file("_review_log.json", {})
    for slug in picks:
        log[slug] = {str(c["n"]): c["id"] for c in cands.get(slug, [])}
    arena.save_side_file("_review_log.json", log)
    added = 0
    for slug, chosen in picks.items():
        for c in cands.get(slug, []):
            key = f"arena-{c['id']}"
            fam = chosen.get(str(c["n"]))
            if not fam:
                rejected[key] = {"reason": "passed over in review", "channel": slug}
                continue
            e = arena.collect_block(c["block"], slug, opts)
            why = arena.judge(e, hashes)
            if why:
                shutil.rmtree(store.ROOT / e["dir"], ignore_errors=True)
                rejected[key] = {"reason": why, "channel": slug}
                print(f"  - {slug} #{c['n']}: {why}")
                continue
            e.update(family=fam, calibration=False, notes="picked in review")
            write_meta(e)
            m["items"].append(e)
            hashes.append(e["hash"])
            added += 1
        cands.pop(slug, None)
        shutil.rmtree(STAGE / slug, ignore_errors=True)
        for g in (STAGE / "_grids").glob(f"{slug}_*.png"):
            g.unlink()
        store.save_manifest(m)
        arena.save_side_file("_rejected.json", rejected)
        print(f"{slug}: {sum(1 for _ in chosen)} picked")
    save_candidates(cands)
    if not cands:
        shutil.rmtree(STAGE, ignore_errors=True)
    print(f"{added} added; collection now {len(m['items'])} pieces")


def main():
    store.console_utf8()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("stage")
    s.add_argument("channels", nargs="+")
    s.add_argument("--per-channel", type=int, default=80)
    sub.add_parser("grids")
    a = sub.add_parser("accept")
    a.add_argument("picks")
    args = ap.parse_args()
    {"stage": stage, "grids": grids, "accept": accept}[args.cmd](args)


if __name__ == "__main__":
    main()
