"""Shared storage for the collection: one folder per item, plus a manifest index.

collection/
  manifest.json                         every item, one entry each (same data as meta.json)
  <source>/<group>/<id>-<title>/        one folder per item
    original.<ext>                      the downloaded image / gif / video
    preview.<ext>                       Are.na's still, for links and embeds
    frames/                             key frames (videos and animated gifs)
    meta.json                           this item's entry
"""
import colorsys, datetime, json, re, subprocess, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COLL = ROOT / "collection"
UA = "UI-Design-collector/1.0 (personal reference collection)"


def set_collection(path):
    global COLL
    COLL = Path(path).resolve()
    COLL.mkdir(parents=True, exist_ok=True)


def rel(p):
    p = Path(p).resolve()
    try:
        return p.relative_to(ROOT).as_posix()
    except ValueError:
        return p.as_posix()


# --- manifest ---------------------------------------------------------------

def load_manifest():
    f = COLL / "manifest.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {"items": []}


def save_manifest(m):
    COLL.mkdir(parents=True, exist_ok=True)
    tmp = COLL / "manifest.json.tmp"
    tmp.write_text(json.dumps(m, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(COLL / "manifest.json")


def write_meta(entry):
    # entry["dir"] is relative to the project root, or absolute when --collection points outside it
    (ROOT / entry["dir"] / "meta.json").write_text(json.dumps(entry, indent=2, ensure_ascii=False), encoding="utf-8")


def new_entry(**kw):
    e = {"id": None, "source": None, "kind": None, "title": "", "description": "", "author": "",
         "url": None, "source_url": None, "provider": None, "channels": [], "dir": None,
         "file": None, "preview": None, "frames": None, "width": None, "height": None,
         "orientation": None, "palette": [], "chroma": None, "tone": None, "hash": None,
         "tags": [], "family": None, "notes": "", "status": "collected",
         "added": datetime.date.today().isoformat()}
    e.update(kw)
    return e


# --- naming -----------------------------------------------------------------

def slugify(s, n=40):
    s = re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")
    return s[:n].rstrip("-")


def item_dir(source, group, item_id, title):
    name = str(item_id) + ("-" + slugify(title) if slugify(title) else "")
    d = COLL / slugify(source) / (slugify(group, 80) or "_") / name
    d.mkdir(parents=True, exist_ok=True)
    return d


EXT = {"image/gif": ".gif", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp",
       "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov"}


# --- http -------------------------------------------------------------------

def http_get(url, headers=None, tries=5, timeout=60):
    """GET with retries on timeouts, 429 and 5xx (Are.na gives the odd 504)."""
    h = {"User-Agent": UA, **(headers or {})}
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout)
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500 or i == tries - 1:
                raise
        except (urllib.error.URLError, TimeoutError):
            if i == tries - 1:
                raise
        time.sleep(2 ** i)


def download(url, dest, max_mb=None):
    """Stream url to dest. Returns dest, or None if it is bigger than max_mb."""
    r = http_get(url)
    size = int(r.headers.get("Content-Length") or 0)
    if max_mb and size > max_mb * 1e6:
        r.close()
        return None
    tmp = Path(str(dest) + ".part")
    with open(tmp, "wb") as f:
        while chunk := r.read(1 << 16):
            f.write(chunk)
            if max_mb and f.tell() > max_mb * 1e6:
                break
    if max_mb and tmp.stat().st_size > max_mb * 1e6:
        tmp.unlink()
        return None
    tmp.replace(dest)
    return dest


# --- frames and colour ------------------------------------------------------

def extract_frames(video, every=1.0):
    fdir = Path(video).parent / "frames"
    fdir.mkdir(exist_ok=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(video),
                    "-vf", f"fps=1/{every}", str(fdir / "%03d.png")])
    frames = sorted(fdir.glob("*.png"))
    if not frames:
        fdir.rmdir()
        return None
    return fdir


def analyze(path):
    """Size, orientation, a 5-colour palette, chroma and tone of an image (middle frame if animated)."""
    from PIL import Image, ImageStat
    try:
        im = Image.open(path)
    except Exception:
        return {}
    w, h = im.size
    if getattr(im, "n_frames", 1) > 1:
        im.seek(im.n_frames // 2)
    im = im.convert("RGB")
    im.thumbnail((160, 160))

    # quantize to 16, then keep the 5 most common that aren't near-duplicates of one already kept
    q = im.quantize(colors=16, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    picked = []
    for _, i in sorted(q.getcolors(), reverse=True):
        c = tuple(pal[i * 3:i * 3 + 3])
        if all(sum((a - b) ** 2 for a, b in zip(c, p)) > 40 ** 2 for p in picked):
            picked.append(c)
        if len(picked) == 5:
            break
    palette = ["#%02x%02x%02x" % c for c in picked]

    # chroma = saturation weighted by brightness, so near-black noise doesn't count as colour
    px = list(im.getdata())
    sat = sum(s * v for s, v in (colorsys.rgb_to_hsv(*(c / 255 for c in p))[1:] for p in px)) / len(px)
    lum = ImageStat.Stat(im.convert("L")).mean[0] / 255

    # difference hash: 64 bits of "is this pixel brighter than its right neighbour", for spotting duplicates
    g = list(im.convert("L").resize((9, 8)).getdata())
    bits = "".join("1" if g[r * 9 + c] > g[r * 9 + c + 1] else "0" for r in range(8) for c in range(8))

    ratio = w / h
    return {"width": w, "height": h, "hash": "%016x" % int(bits, 2),
            "orientation": "landscape" if ratio > 1.15 else "portrait" if ratio < 0.87 else "square",
            "palette": palette,
            "chroma": "high-chroma" if sat > 0.28 else "muted-chroma",
            "tone": "light" if lum > 0.5 else "dark"}


def hash_distance(a, b):
    return (int(a, 16) ^ int(b, 16)).bit_count()


def auto_tags(entry):
    return [t for t in (entry["kind"], entry["orientation"], entry["chroma"], entry["tone"]) if t]


def is_animated(path):
    from PIL import Image
    try:
        return getattr(Image.open(path), "n_frames", 1) > 1
    except Exception:
        return False


def console_utf8():
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
