"""Collect Are.na channels into the collection, one folder per block.

Usage:
  python scraper/arena.py discover [--only "ascii,dithering"] [--dry-run] [--per-channel 25] [--max-items 400]
  python scraper/arena.py search "creative coding" [--n 15]
  python scraper/arena.py channel <slug-or-url> [<slug-or-url> ...] [--limit N]
Common options: --max-mb 50  --videos  --tags a,b  --keep-all  --collection PATH

discover walks scraper/keywords.txt, vets the channels each term finds (see QUALITY), and collects
only the ones that pass. A term that finds nothing good is skipped, not widened.
Public channels need no login. For private ones, set ARENA_TOKEN to a personal access token.
--videos also downloads YouTube/Vimeo embeds (needs: pip install yt-dlp). Re-running skips
blocks already collected or rejected, so it doubles as "fetch what's new".
"""
import argparse, datetime, importlib.util, json, os, shutil, subprocess, sys, time, urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import store
from store import (EXT, analyze, auto_tags, download, extract_frames, hash_distance, is_animated,
                   item_dir, new_entry, rel, write_meta)

API = "https://api.are.na/v2"
PER = 50  # 100 per page sometimes times out (504)
KEYWORDS = Path(__file__).resolve().parent / "keywords.txt"

# Quality over volume: these decide what gets in. --keep-all turns the block filters off.
QUALITY = {
    # blocks
    "min_long": 320,           # px; long side below this is a thumbnail or icon
    "min_short": 150,          # (the short side can be small: 480x270 is a normal Tumblr gif)
    "dup_bits": 5,             # an image within this many bits of one already kept is a duplicate
    "stop_after_rejects": 15,  # a channel that keeps giving rejects has drifted off-topic: stop it
    # channels (discover)
    "min_blocks": 12,
    "min_followers": 10,
    "min_visual": 0.55,        # share of image / gif / video / embed blocks on its first page
    "channels_per_term": 2,
}
VISUAL = {"Image", "Media"}


def api(path, **params):
    url = f"{API}{path}?{urllib.parse.urlencode(params)}" if params else f"{API}{path}"
    tok = os.environ.get("ARENA_TOKEN")
    r = store.http_get(url, {"Authorization": f"Bearer {tok}"} if tok else None)
    time.sleep(0.3)
    return json.loads(r.read().decode("utf-8"))


def channel_slug(s):
    return urllib.parse.urlparse(s).path.rstrip("/").split("/")[-1] if "/" in s else s


def is_visual(b):
    ct = (b.get("attachment") or {}).get("content_type") or ""
    return b["class"] in VISUAL or (b["class"] == "Attachment" and ct.startswith(("video/", "image/")))


def side_file(name, default):
    f = store.COLL / "arena" / name
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else default


def save_side_file(name, data):
    f = store.COLL / "arena" / name
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


# --- search -----------------------------------------------------------------

def search(args):
    d = api("/search/channels", q=args.query, per=args.n)
    print(f"{d.get('total_pages', '?')} pages of results; top {len(d['channels'])}:\n")
    print(f"{'blocks':>6} {'follow':>6}  slug  —  title (owner)")
    for c in d["channels"]:
        owner = (c.get("user") or {}).get("full_name") or c.get("owner_slug")
        print(f"{c['length']:>6} {c.get('follower_count', 0):>6}  {c['slug']}  —  {c['title']} ({owner})")


# --- one block --------------------------------------------------------------

def collect_block(b, slug, args):
    cls, bid = b["class"], b["id"]
    src = b.get("source") or {}
    img = b.get("image") or {}
    img_url = (img.get("original") or {}).get("url")
    img_ext = EXT.get(img.get("content_type"), ".jpg")
    title = b.get("title") or ""

    d = item_dir("arena", slug, bid, title)
    e = new_entry(id=f"arena-{bid}", source="arena", title=title or b.get("generated_title") or "",
                  description=b.get("description") or "",
                  author=(b.get("user") or {}).get("full_name") or "",
                  url=f"https://www.are.na/block/{bid}", source_url=src.get("url"),
                  provider=(src.get("provider") or {}).get("name"),
                  channels=[slug], dir=rel(d),
                  arena={"block_id": bid, "class": cls, "connected_at": b.get("connected_at"),
                         "created_at": b.get("created_at")})
    main = None

    if cls == "Image":
        e["kind"] = "gif" if img_ext == ".gif" else "image"
        main = download(img_url, d / f"original{img_ext}", args.max_mb)
    elif cls == "Attachment":
        a = b.get("attachment") or {}
        ct = a.get("content_type") or ""
        if ct.startswith(("video/", "image/")):
            e["kind"] = "video" if ct.startswith("video/") else "gif" if ct == "image/gif" else "image"
            main = download(a["url"], d / f"original.{a.get('extension') or 'bin'}", args.max_mb)
        else:
            e["kind"] = "file"
            e["notes"] = f"attachment not downloaded: {a.get('file_name')} ({ct})"
    elif cls == "Media":
        e["kind"] = "embed"
        if args.videos and src.get("url"):
            main = ytdlp(src["url"], d, args.max_mb)
            if main:
                e["kind"] = "video"
    elif cls == "Link":
        e["kind"] = "link"
    elif cls == "Text":
        e["kind"] = "text"
        e["text"] = b.get("content") or ""

    if main:
        e["file"] = main.name
    elif img_url:
        # Are.na's resized still: the site screenshot for links, the thumbnail for embeds
        p = download((img.get("large") or {}).get("url") or img_url, d / f"preview{img_ext}", args.max_mb)
        e["preview"] = p.name if p else None

    if not main:
        e["status"] = ("text" if e["kind"] == "text"
                       else "too-large" if e["kind"] in ("image", "gif", "video")  # download() refused it
                       else "preview-only")

    # frames for anything that moves; colour from the middle frame / the image / the preview
    look = main or (d / e["preview"] if e["preview"] else None)
    if main and (e["kind"] == "video" or is_animated(main)):
        fdir = extract_frames(main, args.every)
        if fdir:
            e["frames"] = "frames"
            if e["kind"] == "video":
                fr = sorted(fdir.glob("*.png"))
                look = fr[len(fr) // 2]
    if look:
        e.update(analyze(look))

    e["tags"] = auto_tags(e) + args.tag_list
    write_meta(e)
    return e


def ytdlp(url, d, max_mb):
    if not importlib.util.find_spec("yt_dlp"):
        print("    (skipping video: pip install yt-dlp to download embeds)")
        return None
    subprocess.run([sys.executable, "-m", "yt_dlp", "-q", "--no-playlist",
                    "-f", "mp4[height<=720]/best[height<=720]/best",
                    "--max-filesize", f"{max_mb}M", "-o", str(d / "original.%(ext)s"), url])
    got = [p for p in d.glob("original.*") if not p.name.endswith(".part")]
    return got[0] if got else None


def precheck(b):
    """Reasons to skip a block before downloading anything."""
    if b["class"] == "Text":
        return "text"
    if b["class"] == "Attachment" and not is_visual(b):
        return "not visual"
    return None


def judge(e, hashes):
    """Reasons to drop a block after looking at it."""
    if e["file"] and e.get("width") and (max(e["width"], e["height"]) < QUALITY["min_long"]
                                         or min(e["width"], e["height"]) < QUALITY["min_short"]):
        return f"too small ({e['width']}x{e['height']})"
    if not e["file"] and not e["preview"]:
        return "nothing to look at"
    if e.get("hash") and any(hash_distance(e["hash"], h) <= QUALITY["dup_bits"] for h in hashes):
        return "duplicate"
    return None


# --- a channel --------------------------------------------------------------

def collect_channel(slug, ctx, limit=0):
    m, index, rejected, hashes, args = ctx["m"], ctx["index"], ctx["rejected"], ctx["hashes"], ctx["args"]
    info = api(f"/channels/{slug}")
    cdir = store.COLL / "arena" / store.slugify(slug, 80)
    cdir.mkdir(parents=True, exist_ok=True)
    keep = {k: info.get(k) for k in ("id", "title", "slug", "length", "status", "created_at", "updated_at")}
    keep["owner"] = (info.get("user") or {}).get("full_name")
    keep["url"] = f"https://www.are.na/{info.get('owner_slug')}/{slug}"
    keep["followers"] = info.get("follower_count")
    if ctx.get("found_by"):
        keep["found_by"] = ctx["found_by"]
    (cdir / "_channel.json").write_text(json.dumps(keep, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n== {info['title']} ({slug}): {info['length']} blocks")

    st = {"new": 0, "known": 0, "rejected": 0, "nested": [], "stopped": None}
    in_a_row = 0
    page = 1
    while True:
        blocks = api(f"/channels/{slug}/contents", page=page, per=PER).get("contents") or []
        if not blocks:
            break
        for b in blocks:
            if b["class"] == "Channel":
                st["nested"].append(b)
                continue
            key = f"arena-{b['id']}"
            if key in index:
                e = index[key]
                if slug not in e["channels"]:
                    e["channels"].append(slug)
                    write_meta(e)
                st["known"] += 1
                continue
            if key in rejected:
                continue

            why = None if args.keep_all else precheck(b)
            e = None
            if not why:
                try:
                    e = collect_block(b, slug, args)
                except Exception as ex:
                    print(f"  ! block {b['id']}: {ex}")
                    continue
                why = None if args.keep_all else judge(e, hashes)
            if why:
                if e:
                    shutil.rmtree(store.ROOT / e["dir"], ignore_errors=True)
                rejected[key] = {"reason": why, "channel": slug}
                st["rejected"] += 1
                in_a_row += 1
                print(f"  - {why}: {b.get('title') or b['id']}"[:90])
                if in_a_row >= QUALITY["stop_after_rejects"]:
                    st["stopped"] = f"{in_a_row} rejects in a row"
                    return st
                continue

            in_a_row = 0
            m["items"].append(e)
            index[key] = e
            if e.get("hash"):
                hashes.append(e["hash"])
            st["new"] += 1
            print(f"  + {e['kind']:<6} {e['status']:<12} {' '.join(e['palette'][:3]):<24} {e['title'][:50]}")
            if st["new"] % 20 == 0:
                store.save_manifest(m)
                save_side_file("_rejected.json", rejected)
            if limit and st["new"] >= limit:
                return st
            if ctx.get("budget") is not None and st["new"] >= ctx["budget"]:
                st["stopped"] = "run's item cap reached"
                return st
        if len(blocks) < PER:
            break
        page += 1
    return st


# --- discover ---------------------------------------------------------------

def load_keywords(path):
    out = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        line = line.split("#")[0].strip()
        if not line:
            continue
        term, _, alias = line.partition("|")
        must = [a.strip().lower() for a in alias.split(",") if a.strip()] or [term.strip().lower()]
        out.append((term.strip(), must))
    return out


def vet(c, must):
    """(reason, detail, visual share): reason is None if the channel is worth collecting. Cheap checks first."""
    if not any(w in c["title"].lower() for w in must):
        return "off-topic title", "", None
    if c["length"] < QUALITY["min_blocks"]:
        return "too few blocks", f"{c['length']} blocks", None
    if (c.get("follower_count") or 0) < QUALITY["min_followers"]:
        return "few followers", f"{c.get('follower_count') or 0} followers", None
    sample = [b for b in api(f"/channels/{c['slug']}/contents", page=1, per=PER).get("contents") or []
              if b["class"] != "Channel"]
    vis = sum(map(is_visual, sample)) / max(len(sample), 1)
    if vis < QUALITY["min_visual"]:
        return "mostly links/text", f"{vis:.0%} visual", vis
    return None, "", vis


def discover(args, ctx):
    terms = load_keywords(args.keywords)
    if args.only:
        want = {w.strip().lower() for w in args.only.split(",")}
        terms = [t for t in terms if t[0].lower() in want]
    have = {p.parent.name for p in (store.COLL / "arena").glob("*/_channel.json")}
    log = side_file("_discovery.json", [])
    total = 0

    for term, must in terms:
        if args.max_items and total >= args.max_items:
            print(f"\nStopping: {total} new items reached the run's cap of {args.max_items}.")
            break
        found = api("/search/channels", q=term, per=20).get("channels") or []
        print(f"\n### {term}: {len(found)} channels")
        passed, skipped = [], {}
        for c in found:
            if c["slug"] in have:
                skipped["already collected"] = skipped.get("already collected", 0) + 1
                continue
            why, detail, vis = vet(c, must)
            log.append({"date": datetime.date.today().isoformat(), "term": term, "slug": c["slug"],
                        "title": c["title"], "blocks": c["length"], "followers": c.get("follower_count"),
                        "visual": vis, "verdict": why or "pass"})
            if why:
                skipped[why] = skipped.get(why, 0) + 1
                if args.dry_run and why != "off-topic title":
                    print(f"   · {c['slug']}  —  {c['title']}: {detail}")
                continue
            passed.append((c, vis))
        passed.sort(key=lambda cv: cv[0].get("follower_count") or 0, reverse=True)
        pick = passed[:QUALITY["channels_per_term"]]
        for c, vis in pick:
            print(f"   ✓ {c['slug']}  —  {c['title']}  ({c['length']} blocks, "
                  f"{c.get('follower_count')} followers, {vis:.0%} visual)")
        print(f"   skipped: " + ", ".join(f"{n} {k}" for k, n in skipped.items()) if skipped else "   skipped: none")
        if not pick:
            print("   thin: nothing distinctive enough here, moving on")
            continue
        if args.dry_run:
            have |= {c["slug"] for c, _ in pick}
            continue
        for c, _ in pick:
            ctx["found_by"] = term
            ctx["budget"] = args.max_items - total if args.max_items else None
            st = collect_channel(c["slug"], ctx, args.per_channel)
            have.add(c["slug"])
            total += st["new"]
            print(f"   {st['new']} new, {st['known']} already had, {st['rejected']} rejected"
                  + (f" — stopped: {st['stopped']}" if st["stopped"] else ""))
            store.save_manifest(ctx["m"])
            save_side_file("_rejected.json", ctx["rejected"])
        save_side_file("_discovery.json", log)
    save_side_file("_discovery.json", log)
    print(f"\n{total} new items this run.")


def main():
    store.console_utf8()
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--max-mb", type=float, default=50, help="skip files bigger than this")
    common.add_argument("--videos", action="store_true", help="also download YouTube/Vimeo embeds (yt-dlp)")
    common.add_argument("--every", type=float, default=1.0, help="seconds between extracted frames")
    common.add_argument("--tags", default="", help="extra tags for everything collected in this run")
    common.add_argument("--keep-all", action="store_true", help="turn the block quality filters off")

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--collection", help="collection folder (default: ./collection)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("search", help="find channels")
    s.add_argument("query")
    s.add_argument("--n", type=int, default=15)
    c = sub.add_parser("channel", parents=[common], help="collect one or more channels")
    c.add_argument("channels", nargs="+", help="channel slug or are.na URL")
    c.add_argument("--limit", type=int, default=0, help="stop after N new blocks per channel")
    dsc = sub.add_parser("discover", parents=[common], help="find and collect channels from keywords.txt")
    dsc.add_argument("--keywords", default=str(KEYWORDS))
    dsc.add_argument("--only", help="comma-separated terms from the keyword file")
    dsc.add_argument("--per-channel", type=int, default=25, help="new blocks per channel")
    dsc.add_argument("--max-items", type=int, default=400, help="cap on new blocks for the whole run")
    dsc.add_argument("--dry-run", action="store_true", help="show which channels pass, collect nothing")
    args = ap.parse_args()
    if args.collection:
        store.set_collection(args.collection)

    if args.cmd == "search":
        return search(args)

    args.tag_list = [t.strip() for t in args.tags.split(",") if t.strip()]
    m = store.load_manifest()
    ctx = {"m": m, "index": {e["id"]: e for e in m["items"]}, "args": args,
           "rejected": side_file("_rejected.json", {}),
           "hashes": [e["hash"] for e in m["items"] if e.get("hash")]}
    try:
        if args.cmd == "discover":
            discover(args, ctx)
        else:
            nested_all = []
            for ch in args.channels:
                st = collect_channel(channel_slug(ch), ctx, args.limit)
                nested_all += st["nested"]
                print(f"   {st['new']} new, {st['known']} already collected, {st['rejected']} rejected"
                      + (f" — stopped: {st['stopped']}" if st["stopped"] else ""))
            if nested_all:
                print("\nChannels linked inside these (add them the same way if they look good):")
                for n in nested_all:
                    print(f"  {n.get('length', '?'):>5}  {n['slug']}  —  {n['title']}")
    finally:
        store.save_manifest(m)
        save_side_file("_rejected.json", ctx["rejected"])
    print(f"\nManifest: {len(m['items'])} items  ->  {rel(store.COLL / 'manifest.json')}")


if __name__ == "__main__":
    main()
