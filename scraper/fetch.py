"""Download a single reference (Tumblr / Instagram / X / YouTube post...), pull key frames, add it to the collection.

Usage: python scraper/fetch.py <url> [--tags tag1,tag2] [--every 1.0] [--max-mb 200]
Saves to collection/links/<site>/<id>-<title>/
Needs: pip install yt-dlp ; ffmpeg on PATH
"""
import argparse, hashlib, importlib.util, json, subprocess, sys, urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import store
from store import analyze, auto_tags, extract_frames, is_animated, item_dir, new_entry, rel, write_meta


def main():
    store.console_utf8()
    ap = argparse.ArgumentParser()
    ap.add_argument("url")
    ap.add_argument("--tags", default="")
    ap.add_argument("--every", type=float, default=1.0, help="seconds between frames")
    ap.add_argument("--max-mb", type=float, default=200)
    ap.add_argument("--collection", help="collection folder (default: ./collection)")
    a = ap.parse_args()
    if a.collection:
        store.set_collection(a.collection)

    m = store.load_manifest()
    if any(i.get("url") == a.url for i in m["items"]):
        print("already in manifest"); return
    if not importlib.util.find_spec("yt_dlp"):
        sys.exit("needs yt-dlp: pip install yt-dlp")

    vid = hashlib.sha1(a.url.encode()).hexdigest()[:10]
    site = urllib.parse.urlparse(a.url).hostname or "web"
    site = site.removeprefix("www.").split(".")[-2] if site.count(".") else site

    title = subprocess.run([sys.executable, "-m", "yt_dlp", "--no-playlist", "--print", "title", a.url],
                           capture_output=True, text=True, encoding="utf-8").stdout.strip()
    d = item_dir("links", site, vid, title)
    r = subprocess.run([sys.executable, "-m", "yt_dlp", "--no-playlist", "-f", "mp4/best",
                        "--max-filesize", f"{a.max_mb}M", "-o", str(d / "original.%(ext)s"), a.url])
    files = [p for p in d.glob("original.*") if not p.name.endswith(".part")]

    e = new_entry(id=f"link-{vid}", source="link", kind="video", title=title, url=a.url,
                  source_url=a.url, provider=site, dir=rel(d))
    if r.returncode == 0 and files:
        main_file = files[0]
        e["file"] = main_file.name
        look = main_file
        if main_file.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp") or is_animated(main_file):
            fdir = extract_frames(main_file, a.every)
            if fdir:
                e["frames"] = "frames"
                fr = sorted(fdir.glob("*.png"))
                look = fr[len(fr) // 2]
        else:
            e["kind"] = "image"
        e.update(analyze(look))
    else:
        e["kind"], e["status"] = "link", "link-only"
    e["tags"] = auto_tags(e) + [t for t in a.tags.split(",") if t]
    write_meta(e)
    m["items"].append(e); store.save_manifest(m)
    print(json.dumps(e, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
