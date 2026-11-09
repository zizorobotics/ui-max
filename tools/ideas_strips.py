# Motion strips for the ideas writers: for every animated piece of the collection (a gif, or a video or link whose
# preview is a gif), four frames sampled evenly through the loop, left to right, magenta bars between, so a writer
# sees the motion in one image read. Strips that already exist are kept. CPU only.
#   python tools/ideas_strips.py . <out dir>
#   node tools/ideas.mjs briefs <brief dir> --strips <out dir>
import json, os, sys
from PIL import Image

root, out = sys.argv[1], sys.argv[2]
H, GAP, SEP = 360, 10, (255, 0, 255)
items = json.load(open(os.path.join(root, 'collection', 'manifest.json'), encoding='utf8'))['items']
os.makedirs(out, exist_ok=True)
ok = 0
for x in items:
    media = x.get('file') or x.get('preview') or ''
    if x.get('family') in (None, 'off-target') or not media or not (x.get('kind') == 'gif' or media.lower().endswith('.gif')):
        continue
    if os.path.exists(os.path.join(out, x['id'] + '.png')):
        continue
    try:
        im = Image.open(os.path.join(root, x['dir'], media))
        n = getattr(im, 'n_frames', 1)
        picks = sorted(set(round(i * (n - 1) / 3) for i in range(4))) if n > 1 else [0]
        tiles = []
        for i in picks:
            im.seek(i)
            f = im.convert('RGB')
            tiles.append(f.resize((max(1, round(f.width * H / f.height)), H), Image.LANCZOS))
        strip = Image.new('RGB', (sum(t.width for t in tiles) + GAP * (len(tiles) - 1), H), SEP)
        xo = 0
        for t in tiles:
            strip.paste(t, (xo, 0))
            xo += t.width + GAP
        strip.save(os.path.join(out, x['id'] + '.png'))
        ok += 1
        print(x['id'], 'frames', n, 'picked', picks)
    except Exception as e:
        print('FAIL', x['id'], repr(e))
print('new strips', ok)
