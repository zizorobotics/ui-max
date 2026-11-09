# Colour placement for the streak field: the reference's mean colour (linear RGB) in NX bins across the slant
# (x0 = x + slope * y, constant along a streak) by NY bands down the frame becomes a table the dot palette rule reads
# (bilinear), with the old noise ramp mixed in for the streak-to-streak hue changes. Modes:
#   init         table = the reference's bin means
#   calib        table *= reference / capture, per bin and channel (renders/frame_000.png), clamped
# Writes the field system's palette rule into ../piece.json and the table into table.json. Run from the repo root:
#   python sketches/glitch-signal/263741-streak-field/work/palette.py init|calib
import json
import sys
import numpy as np
from PIL import Image

here = 'sketches/glitch-signal/263741-streak-field'
mode = sys.argv[1]
NX, NY = 24, 2
SLOPE, X0SPAN = 0.27, 1828.0
W, H = 1600, 843


def lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def bins(path):
    a = lin(np.asarray(Image.open(path).convert('RGB').resize((W, H))).astype(float) / 255.0)
    yy, xx = np.mgrid[0:H, 0:W]
    x0 = xx + SLOPE * yy
    ix = np.clip((x0 / X0SPAN * NX).astype(int), 0, NX - 1)
    iy = np.clip((yy / H * NY).astype(int), 0, NY - 1)
    out = np.zeros((NY, NX, 3))
    for j in range(NY):
        for i in range(NX):
            m = (ix == i) & (iy == j)
            out[j, i] = a[m].mean(axis=0) if m.any() else 0.0
    return out


ref = bins('collection/arena/touchdesigner-inspiration/263741-color-119b-jpg/original.jpg')
if mode == 'init':
    tab = ref.copy()
else:
    tab = np.array(json.load(open(f'{here}/work/table.json')))
    ours = bins(f'{here}/renders/frame_000.png')
    gain = np.clip(ref / np.maximum(ours, 1e-4), 0.4, 2.5)
    print('mean gain per channel', np.round(gain.reshape(-1, 3).mean(axis=0), 3))
    tab = np.clip(tab * gain, 0.0, 1.5)
json.dump(tab.tolist(), open(f'{here}/work/table.json', 'w'))

doc = json.load(open(f'{here}/piece.json'))
rules = doc['systems']['field']['rules']
pal = next(r for r in rules if r['id'] == 'palette')
P = pal['rule']['params']
for k in list(P):
    if k.startswith('k') and k[1:].isdigit():
        del P[k]
names = []
for j in range(NY):
    for i in range(NX):
        n = f'k{j * NX + i}'
        P[n] = [round(float(v), 5) for v in tab[j, i]]
        names.append(f'R.{n}')
P['x0span'] = X0SPAN
P['H'] = H
P.setdefault('hue', 0.35)
# the old ramp (c0..c5 by anisotropic noise) gives each dot a hue; the table gives the place its colour and level
wgsl = (
    'let $px = vec2f(p.pos.x, -p.pos.y); let $x0 = $px.x + R.slope * $px.y; '
    'let $n = clamp(snoise2(vec2f($x0 * R.freq, $px.y * R.freq * R.stretch) + R.off) * 0.6 + 0.5 + R.bias + (hash12(p.pos.xy * 0.913 + vec2f(1.7, 2.9)) - 0.5) * R.spread, 0.0, 0.999); '
    'let $h = hash12(p.pos.xy * 0.731 + vec2f(3.1, 7.7)); let $h2 = hash12(p.pos.xy * 1.913 + vec2f(9.4, 1.3)); '
    'let $t = $n * 5.0; let $f = fract($t); var $a = R.c0; var $b = R.c1; '
    'if ($t >= 1.0) { $a = R.c1; $b = R.c2; } if ($t >= 2.0) { $a = R.c2; $b = R.c3; } if ($t >= 3.0) { $a = R.c3; $b = R.c4; } if ($t >= 4.0) { $a = R.c4; $b = R.c5; } '
    'let $ramp = mix($a, $b, $f); '
    f'var $tab = array<vec3f, {NX * NY}>({", ".join(names)}); '
    f'let $u = clamp($x0 / R.x0span * {NX}.0 - 0.5, 0.0, {NX - 1}.0); let $v = clamp($px.y / R.H * {NY}.0 - 0.5, 0.0, {NY - 1}.0); '
    f'let $i0 = u32(floor($u)); let $i1 = min($i0 + 1u, {NX - 1}u); let $fu = $u - floor($u); '
    f'let $place = mix(mix($tab[$i0], $tab[$i1], $fu), mix($tab[{NX}u + $i0], $tab[{NX}u + $i1], $fu), $v); '
    'let $lp = dot($place, vec3f(0.2126, 0.7152, 0.0722)); let $lr = max(dot($ramp, vec3f(0.2126, 0.7152, 0.0722)), 0.02); '
    'var $c = mix($place, $ramp * ($lp / $lr), R.hue); '
    'if ($h < R.accent) { $c = R.a0; if ($h2 > 0.35) { $c = R.a1; } if ($h2 > 0.6) { $c = R.a2; } if ($h2 > 0.8) { $c = R.a3; } } '
    'let $s = smoothstep(-0.5, 0.4, snoise2(vec2f($x0 * 0.06, $px.y * 0.0025) + R.off + vec2f(13.0, 5.0))); '
    'let $B = smoothstep(-0.8, 0.5, snoise2(vec2f($x0 * 0.006, $px.y * 0.0012) + R.off + vec2f(31.0, 3.0))); '
    'p.color = vec4f(max($c, vec3f(0.0)) * mix(R.dark, 1.0, $s) * mix(0.4, 1.0, $B) * mix(0.7, 1.1, hash12(p.pos.xy * 3.3 + vec2f(1.0, 0.0))), 1.0);'
)
pal['rule']['wgsl'] = wgsl
json.dump(doc, open(f'{here}/piece.json', 'w'), indent=1)
print('table', mode, 'mean', np.round(tab.reshape(-1, 3).mean(axis=0), 3), 'wrote piece.json')
