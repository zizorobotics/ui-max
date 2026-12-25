# How small can the light passes be made before the pole shows it? The three passes of a bake are written as WebP at
# several qualities, read back, and the pole is put together from each (at rest, live.py) and set against the pole put
# together from the passes as rendered. Prints, per quality: the three files' size, and how far the finished picture
# moved, in steps of the screen's 255 (on the pole).
#   python squeeze.py <bake folder> [zoom]
import sys, io, json
import numpy as np
from PIL import Image
import live as L

bake = sys.argv[1]; z = int(sys.argv[2]) if len(sys.argv) > 2 else 1
meta = json.load(open(f'{bake}/live.json')); live = meta['live']
src = [Image.open(f'{bake}/z{z}/e{k}/anim_000.png').convert('RGB') for k in range(3)]
cut, drum = L.coverage(f'{bake}/z{z}/cut/anim_000.png'), L.coverage(f'{bake}/z{z}/drum/anim_000.png')
H, W = cut.shape
w = L.weights(L.paint(W, H, live, meta['rest'], z, n=4), L.zone(drum, H, z), live['shares'])
def decode(im):
    u = np.minimum(L.from_srgb(np.asarray(im.convert('RGB'), np.float64) / 255), 0.985)
    return u / (1 - u)
base = L.picture([decode(im) for im in src], w)
on = cut > 0.5
png = 0
for im in src:
    b = io.BytesIO(); im.save(b, 'PNG', optimize=True); png += b.tell()
print(f'{W} x {H}, zoom {z}: as PNG {png / 1e6:.2f} MB for the three passes')
from PIL import features
tries = [('WEBP', 'lossless', dict(lossless=True, quality=100, method=6)), ('WEBP', '97', dict(quality=97, method=6)), ('WEBP', '90', dict(quality=90, method=6)),
         ('WEBP', '97 sharp', dict(quality=97, method=6, use_sharp_yuv=True)), ('WEBP', '90 sharp', dict(quality=90, method=6, use_sharp_yuv=True)),
         ('JPEG', '98 4:4:4', dict(quality=98, subsampling=0, optimize=True)), ('JPEG', '95 4:4:4', dict(quality=95, subsampling=0, optimize=True)), ('JPEG', '90 4:4:4', dict(quality=90, subsampling=0, optimize=True))]
if features.check('avif'):
    tries += [('AVIF', '95 4:4:4', dict(quality=95, subsampling='4:4:4', speed=4)), ('AVIF', '90 4:4:4', dict(quality=90, subsampling='4:4:4', speed=4)), ('AVIF', '80 4:4:4', dict(quality=80, subsampling='4:4:4', speed=4))]
else: print('  (this Pillow cannot write AVIF)')
# the grain in the passes is not worth keeping: the same measure against the passes smoothed a touch tells a format
# that only loses grain from one that moves edges
for fmt, label, kw in tries:
    size, back = 0, []
    try:
        for im in src:
            b = io.BytesIO(); im.save(b, fmt, **kw); size += b.tell(); b.seek(0); back.append(decode(Image.open(b)))
    except Exception as e:
        print(f'  {fmt} {label}: {e}'); continue
    d = np.abs(L.picture(back, w) - base)[on] * 255
    print(f"  {fmt:4s} {label:>10}   {size / 1e6:5.2f} MB   mean {d.mean():.2f}   95th {np.percentile(d, 95):.1f}   99.9th {np.percentile(d, 99.9):.1f}   worst {d.max():.0f}")
