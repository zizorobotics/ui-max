# The proof that the pole can be turned live: one frame put together from LIGHT PASSES and the model's arithmetic,
# held against the same frame path traced whole.
#
# The passes (sketch.js flat / tone 4 / matte): the pole wearing one enamel all over, three times (black, gold, ivory),
# as light (not yet a picture); its cut-out; the cut-out of the painted drum alone. The light on a turning pole never
# changes, so a frame at ANY turn is: at each pixel, the enamel the helix puts under the camera's ray at that turn
# picks which of the three renders shows (live.py). Then the tone curve, as the film's finish.
#
#   python rebuild.py <folder with ref e0 e1 e2 cut drum> <live.json> <yaw degrees> [zoom] [--out sheet.png]
# Prints how far the rebuilt frame is from the path-traced one, in steps of the screen's 255.

import sys, json
import numpy as np
from PIL import Image
import live as L

args = sys.argv[1:]
out = None
if '--out' in args: i = args.index('--out'); out = args[i + 1]; del args[i:i + 2]
folder, live, yaw = args[0], json.load(open(args[1])), float(args[2])
zoom = float(args[3]) if len(args) > 3 else 1.0
one = lambda name: f'{folder}/{name}/anim_000.png'

E = [L.light(one('e0')), L.light(one('e1')), L.light(one('e2'))]
cut, drum, ref = L.coverage(one('cut')), L.coverage(one('drum')), L.read(one('ref'))
H, W = ref.shape[:2]
p = L.paint(W, H, live, yaw, zoom)
built = L.picture(E, L.weights(p, L.zone(drum, H), live['shares']))

d = np.abs(built - ref) * 255
on_drum = drum > 0.5; on_pole = cut > 0.5
edges = on_drum & (p.max(-1) < 0.999)
print(f'yaw {yaw:g}, zoom {zoom:g}, {W} x {H}')
for name, m in (('the whole frame', np.ones_like(on_pole)), ('the pole', on_pole), ('the drum', on_drum), ('the paint\'s edges on the drum', edges)):
    v = d[m]
    print(f'  {name:32s} mean {v.mean():.2f}   95th {np.percentile(v, 95):.1f}   99.9th {np.percentile(v, 99.9):.1f}   worst {v.max():.0f}   ({int(m.sum())} px)')
# a lean one way? the mean of (rebuilt − path traced) per channel where the drum is one enamel through and through
for k, name in enumerate(('black', 'gold', 'ivory')):
    m = on_drum & (p[..., k] > 0.999)
    if m.sum() > 50:
        v = (built - ref)[m] * 255
        print(f'  lean on pure {name:6s} r {v[:, 0].mean():+.2f}  g {v[:, 1].mean():+.2f}  b {v[:, 2].mean():+.2f}   ({int(m.sum())} px)')
# where the largest differences are (so a fault has an address): the share of them near the drum's ends, its sides
big = (d.max(-1) > 12) & on_pole
if big.any():
    ys, xs = np.nonzero(big); dy, dx = np.nonzero(on_drum)
    top, bot, lft, rgt = dy.min(), dy.max(), dx.min(), dx.max()
    ends = ((ys < top + 4) | (ys > bot - 4)).mean(); sides = ((xs < lft + 4) | (xs > rgt - 4)).mean()
    print(f'  over 12 steps: {int(big.sum())} px; {100 * (~on_drum[ys, xs]).mean():.0f} % on the caps, {100 * ends:.0f} % within 4 px of the drum\'s ends, {100 * sides:.0f} % within 4 px of its sides')
if out:
    sheet = np.concatenate([ref, built, np.clip(d / 255 * 8, 0, 1)], axis=1)
    Image.fromarray((np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out)
    print('wrote', out, '(path traced | rebuilt | difference x 8)')
