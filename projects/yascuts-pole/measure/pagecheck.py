# The numbers of pagecheck.mjs: the page's picture of the pole at each moment, where the pole is (its cut-out, a
# little inside its outline: the outline itself lies on the page's colour on one side and on the render's wall on the
# other), against two things:
#   the reference   the film frame the path tracer rendered WHOLE for that moment. Two renders never share their
#                   grain, so this cannot come under about one step of 255; it says the page shows the SAME POLE.
#   its own sums    the same moment worked out here in numpy from the very pictures the page loaded (live.py: 6 × 6
#                   looks a pixel, the shutter looked at 16 moments). Same grain, so this says the page's shader DOES
#                   the arithmetic it is meant to. (The caps' rivets turn in the reference and stand still on the page.)
# Exit 1 if the drum is further off than a page that works has ever been (LIMIT).
#   python pagecheck.py <moments.json>

import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import live as L

LIMIT = { 'reference': 3.0, 'own sums': 1.5 }      # the drum's mean distance, in steps of 255 (measured: 1.2 – 2.1, 0.4 – 0.9)

def rgb(path, size=None):
    im = Image.open(path).convert('RGB')
    if size and im.size != tuple(size): im = im.resize(tuple(size), Image.BOX if im.size[0] > size[0] else Image.BICUBIC)
    return np.asarray(im, np.float64) / 255

far = { 'reference': 0.0, 'own sums': 0.0 }
for m in json.load(open(sys.argv[1])):
    page = rgb(m['shot']); cw, ch = m['canvas']
    w = min(page.shape[1], cw - m['from']); page = page[:, :w]         # (a screenshot's edge can land a pixel wide of the canvas's)
    cols = slice(m['from'], m['from'] + w)
    ref = rgb(m['ref'], (cw, ch))[:, cols]
    # the cut-out and the paint's zone at this zoom: the close-up's own where the camera is zoomed all the way, else the
    # whole pole's, enlarged about the frame's middle as the page enlarges it
    z = m['zoom']; closeUp = abs(z - m['close']) < 1e-3; own = m['closeUp'] if closeUp else m['whole'] if abs(z - 1) < 1e-3 else None
    if closeUp: mk = rgb(m['closeUp']['mask'], (cw, ch))
    else:
        base = Image.open(m['whole']['mask']).convert('RGB')
        bw, bh = base.size; cx, cy = bw / 2, bh / 2
        mk = np.asarray(base.resize((cw, ch), Image.BICUBIC, box=(cx - bw / (2 * z), cy - bh / (2 * z), cx + bw / (2 * z), cy + bh / (2 * z))), np.float64) / 255
    mk = mk[:, cols]
    inside = ndi.binary_erosion(mk[..., 0] > 0.99, iterations=2)
    drum = inside & ndi.binary_erosion(mk[..., 1] > 0.5, iterations=max(2, round(0.012 * ch * z)))   # the drum, clear of the collars' lips
    d = np.abs(page - ref) * 255
    line = f"{m['t']:>4} s  frame {m['frame']:>3}  zoom {z:.2f}  {m['phase']:7s}"
    for name, sel in (('pole', inside), ('drum', drum)):
        v = d[sel]
        if v.size: line += f"   {name}: mean {v.mean():.2f}  95th {np.percentile(v, 95):.1f}  99.9th {np.percentile(v, 99.9):.1f}"
    lean = (page - ref)[drum].mean(0) * 255 if drum.any() else np.zeros(3)
    print(line + f"   lean {lean[0]:+.2f} {lean[1]:+.2f} {lean[2]:+.2f}")
    if drum.any(): far['reference'] = max(far['reference'], float(d[drum].mean()))
    Image.fromarray((np.clip(np.concatenate([page, ref, np.clip(d / 255 * 8, 0, 1) * inside[..., None]], axis=1), 0, 1) * 255 + 0.5).astype(np.uint8)).save(m['sheet'])
    if own and Image.open(own['black']).size == (cw, ch):
        E = [L.light(own[k]) for k in ('black', 'gold', 'ivory')]
        p = L.paint(cw, ch, m['live'], m['turn'], z, n=6, span=m['span'], looks=16 if abs(m['span']) > 0.2 else 4)
        want = L.picture(E, L.weights(p, rgb(own['mask'])[..., 1] > 0.5, m['live']['shares']))[:, cols]
        dn = np.abs(page - want) * 255
        edge = drum & (p[:, cols].max(-1) < 0.999)
        print(f"        against its own sums in numpy:   drum: mean {dn[drum].mean():.2f}  95th {np.percentile(dn[drum], 95):.1f}  99.9th {np.percentile(dn[drum], 99.9):.1f}"
              + (f"   paint's edges: mean {dn[edge].mean():.2f}  95th {np.percentile(dn[edge], 95):.1f}" if edge.any() else ''))
        far['own sums'] = max(far['own sums'], float(dn[drum].mean()))
        Image.fromarray((np.clip(np.concatenate([page, want, np.clip(dn / 255 * 8, 0, 1) * inside[..., None]], axis=1), 0, 1) * 255 + 0.5).astype(np.uint8)).save(m['sheet'].replace('check-', 'own-'))
bad = [k for k in far if far[k] > LIMIT[k]]
print(f"the drum at its furthest: {far['reference']:.2f} from the reference, {far['own sums']:.2f} from its own sums (of 255)" + (f"   TOO FAR: {', '.join(bad)}" if bad else ''))
sys.exit(1 if bad else 0)
