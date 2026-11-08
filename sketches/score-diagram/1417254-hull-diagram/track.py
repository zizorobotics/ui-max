"""Track the nine circles of arena-1417254 through its 201 gif frames (noir-line-1, CPU only).
    python sketches/score-diagram/1417254-hull-diagram/track.py            → positions.json (+ a check sheet)
    python sketches/score-diagram/1417254-hull-diagram/track.py peaks 0    → the peaks of one frame, to name them
Each frame: the lit pixels correlated (FFT) with a thin ring of the circles' radius, so a peak sits on every circle's
centre whatever crosses it (labels, hulls, arrows); the nine best peaks, at least MIN_SEP apart, are matched to the
previous frame's nine by distance (each circle moves a few px a frame). Sub-pixel: a parabola through the peak.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
REF = os.path.join(ROOT, 'collection', 'arena', 'creative-technologies-4m3a2ffks9c', '1417254-cybernetics-conference-diagram-by-dan-ta', 'original.gif')
R = 33.0            # the circles' radius (boxes.py line h across one: 621.4 … 687.6)
MIN_SEP = 9         # px between two peaks (overlapping circles' centres come this close)
N = 9
WIN = 16            # px a circle is looked for round where it should be (they move up to ~10 px a frame)


def frames():
    im = Image.open(REF)
    k = 0
    while True:
        try:
            im.seek(k)
        except EOFError:
            return
        yield np.asarray(im.convert('L'), dtype=np.float64) / 255.0
        k += 1


def ring_kernel(shape):
    H, W = shape
    yy, xx = np.mgrid[0:H, 0:W]
    yy = np.where(yy > H // 2, yy - H, yy)
    xx = np.where(xx > W // 2, xx - W, xx)
    d = np.hypot(xx, yy)
    g = lambda c: np.exp(-((d - c) ** 2) / (2 * 0.7 ** 2))
    ring = g(R)                                                # the ring, with negative side lobes 2.5 px in and out:
    side = 0.5 * (g(R - 2.5) + g(R + 2.5))                     # a field of many lines cancels, a thin lone ring does not
    k = ring / ring.sum() - side / side.sum()
    return np.fft.rfft2(k)


def accumulate(img, K):
    lit = (img > 0.35).astype(np.float64)
    return np.fft.irfft2(np.fft.rfft2(lit) * K, s=img.shape)


ANG = np.linspace(0, 2 * np.pi, 96, endpoint=False)


def coverage(img, x, y):
    """the share of a radius-R ring round (x, y) that lies on ink (within a pixel): ~1 on a drawn circle, ~0 in the void"""
    H, W = img.shape
    hit = 0
    for a in ANG:
        ok = False
        for dr in (-2, -1, 0, 1, 2):
            px, py = int(x + (R + dr) * np.cos(a)), int(y + (R + dr) * np.sin(a))
            if 0 <= px < W and 0 <= py < H and img[py, px] > 0.3:
                ok = True
                break
        hit += ok
    return hit / len(ANG)


def local_peak(acc, at, win=12, taken=()):
    """the best centre within win px of `at` (sub-pixel), avoiding discs of 6 px round centres already taken this frame"""
    H, W = acc.shape
    x0, y0 = min(max(int(at[0]), win), W - win - 1), min(max(int(at[1]), win), H - win - 1)
    ys, xs = slice(max(y0 - win, 0), min(y0 + win + 1, H)), slice(max(x0 - win, 0), min(x0 + win + 1, W))
    a = acc[ys, xs].copy()
    yy, xx = np.mgrid[ys, xs]
    a[np.hypot(xx + 0.5 - at[0], yy + 0.5 - at[1]) > win] = -np.inf
    for tx, ty in taken:
        a[np.hypot(xx + 0.5 - tx, yy + 0.5 - ty) < 6] = -np.inf
    j = int(np.argmax(a))
    y, x = yy.flat[j], xx.flat[j]
    def sub(m, c, p):
        den = m - 2 * c + p
        return 0.0 if abs(den) < 1e-12 else max(-0.5, min(0.5, 0.5 * (m - p) / den))
    sx = sub(acc[y, max(x - 1, 0)], acc[y, x], acc[y, min(x + 1, W - 1)])
    sy = sub(acc[max(y - 1, 0), x], acc[y, x], acc[min(y + 1, H - 1), x])
    return x + 0.5 + sx, y + 0.5 + sy, float(acc[y, x])


def peaks(img, K, n=N):
    lit = (img > 0.35).astype(np.float64)
    acc = np.fft.irfft2(np.fft.rfft2(lit) * K, s=img.shape)
    out = []
    a = acc.copy()
    H, W = a.shape
    for _ in range(n + 4):
        y, x = np.unravel_index(int(np.argmax(a)), a.shape)
        v = a[y, x]
        if v <= 0:
            break
        # sub-pixel by a parabola in x and y
        def sub(m, c, p):
            den = m - 2 * c + p
            return 0.0 if abs(den) < 1e-12 else 0.5 * (m - p) / den
        sx = sub(acc[y, max(x - 1, 0)], acc[y, x], acc[y, min(x + 1, W - 1)])
        sy = sub(acc[max(y - 1, 0), x], acc[y, x], acc[min(y + 1, H - 1), x])
        out.append((x + 0.5 + sx, y + 0.5 + sy, float(v)))
        y0, y1, x0, x1 = max(y - MIN_SEP, 0), min(y + MIN_SEP + 1, H), max(x - MIN_SEP, 0), min(x + MIN_SEP + 1, W)
        yy, xx = np.mgrid[y0:y1, x0:x1]
        a[y0:y1, x0:x1][np.hypot(xx - x, yy - y) <= MIN_SEP] = -1
    return out


def descriptor(img, x, y, h=22, w=30):
    """the label inside a circle as a unit vector: the ink within 27 px of the centre (the ring itself left out), softened"""
    H, W = img.shape
    x0, y0 = int(round(x)) - w, int(round(y)) - h
    patch = np.zeros((2 * h, 2 * w))
    ys0, ys1, xs0, xs1 = max(y0, 0), min(y0 + 2 * h, H), max(x0, 0), min(x0 + 2 * w, W)
    if ys1 > ys0 and xs1 > xs0:
        patch[ys0 - y0:ys1 - y0, xs0 - x0:xs1 - x0] = img[ys0:ys1, xs0:xs1] > 0.35
    yy, xx = np.mgrid[-h:h, -w:w]
    patch[np.hypot(xx + 0.5, yy + 0.5) > 27] = 0
    p = (patch + np.roll(patch, 1, 0) + np.roll(patch, -1, 0)) / 3
    p = (p + np.roll(p, 1, 1) + np.roll(p, -1, 1)) / 3
    p = p - p.mean()
    n = np.linalg.norm(p)
    return (p / n).ravel() if n > 0 else p.ravel()


def identify(imgs, LAMBDA=float(sys.argv[2]) if len(sys.argv) > 2 else 0.2, EARLY=25):
    """who is who: the tracks keep their places, the names follow the labels. Each name's template is its label read where
    its track is most alone in the first EARLY frames; every frame, tracks are matched to names (Hungarian) by how well
    their label reads as each name, weighted by how alone the circle is, with a cost LAMBDA for changing a track's name."""
    from scipy.optimize import linear_sum_assignment
    pos = json.load(open(os.path.join(HERE, 'positions.json'), encoding='utf-8'))
    T = np.array(pos['frames'])                                  # frames × tracks × 2
    nf = len(T)
    def alone(k, j):
        d = np.hypot(T[k, :, 0] - T[k, j, 0], T[k, :, 1] - T[k, j, 1])
        d[j] = np.inf
        return d.min()
    temps = []
    for i in range(N):
        kb = max(range(min(EARLY, nf)), key=lambda k: alone(k, i))
        temps.append(descriptor(imgs[kb], *T[kb, i]))
        print(f'  template {pos["names"][i]!r}: frame {kb}, nearest other {alone(kb, i):.0f} px')
    temps = np.array(temps)
    ident = list(range(N))                                       # track j carries name ident[j]
    out, changes = [], 0
    for k in range(nf):
        S = np.array([descriptor(imgs[k], *T[k, j]) for j in range(N)]) @ temps.T     # tracks × names
        w = np.array([np.clip((alone(k, j) - 20) / 30, 0, 1) for j in range(N)])
        cost = -w[:, None] * S + LAMBDA * (np.arange(N)[None, :] != np.array(ident)[:, None])
        rows, cols = linear_sum_assignment(cost)
        new = [0] * N
        for r, c in zip(rows, cols):
            new[r] = int(c)
        changes += sum(a != b for a, b in zip(new, ident))
        ident = new
        byname = [None] * N
        for j in range(N):
            byname[ident[j]] = [round(float(T[k, j, 0]), 2), round(float(T[k, j, 1]), 2)]
        out.append(byname)
    pos['frames'] = out
    pos['identified'] = { 'lambda': LAMBDA, 'renames': changes }
    json.dump(pos, open(os.path.join(HERE, 'positions.json'), 'w', encoding='utf-8'))
    print(f'positions.json re-named by label: {changes} track renames over {nf} frames')


def main():
    imgs = list(frames())
    if len(sys.argv) > 1 and sys.argv[1] == 'ident':
        identify(imgs)
        draw_sheet(imgs, json.load(open(os.path.join(HERE, 'positions.json'), encoding='utf-8'))['frames'])
        return
    if len(sys.argv) > 2 and sys.argv[1] == 'save':          # save frame k (look/frame_k.png) to read it
        k = int(sys.argv[2])
        os.makedirs(os.path.join(HERE, 'look'), exist_ok=True)
        Image.fromarray((imgs[k] * 255).astype(np.uint8)).save(os.path.join(HERE, 'look', f'frame_{k:03d}.png'))
        print(f'look/frame_{k:03d}.png of {len(imgs)}')
        return
    K = ring_kernel(imgs[0].shape)
    if len(sys.argv) > 2 and sys.argv[1] == 'cov':           # ring coverage of the named circles in frame k (debug)
        k = int(sys.argv[2])
        names = json.load(open(os.path.join(HERE, 'names.json'), encoding='utf-8'))
        print('max', imgs[k].max(), 'p99.5', np.percentile(imgs[k], 99.5))
        for c in names:
            print(c['name'].replace('\n', ' '), round(coverage(imgs[k], *c['at']), 2))
        return
    if len(sys.argv) > 2 and sys.argv[1] == 'peaks':
        k = int(sys.argv[2])
        for x, y, v in peaks(imgs[k], K):
            print(f'{x:7.1f} {y:7.1f}  {v:.3f}')
        return
    names = json.load(open(os.path.join(HERE, 'names.json'), encoding='utf-8'))   # [{ name, at: [x, y] } in frame 0]
    prev = np.array([c['at'] for c in names], dtype=np.float64)
    vel = np.zeros_like(prev)
    track, weak = [], []
    for k, img in enumerate(imgs):
        acc = accumulate(img, K)
        guess = prev + vel                                      # where each circle should be, moving as it moved
        first = [local_peak(acc, g, win=WIN) for g in guess]
        order = np.argsort([-f[2] for f in first])              # the clearest circles first, then the rest round them
        cur, taken = prev.copy(), []
        for i in order:
            x, y, v = local_peak(acc, guess[i], win=WIN, taken=taken)
            if not np.isfinite(v) or v <= 0:
                weak.append((k, names[i]['name']))               # hidden this frame: keep it moving as it was
                cur[i] = guess[i]
            else:
                cur[i] = (x, y)
            taken.append(tuple(cur[i]))
        # a track that sits on no circle has been lost (two circles passed close): take it to the best free circle
        for i in range(N):
            if coverage(img, *cur[i]) >= 0.45:
                continue
            free = [p for p in peaks(img, K, n=N + 6)
                    if coverage(img, p[0], p[1]) >= 0.7 and all(np.hypot(p[0] - cur[j][0], p[1] - cur[j][1]) > 8 for j in range(N) if j != i)]
            if free:
                p = min(free, key=lambda q: np.hypot(q[0] - guess[i][0], q[1] - guess[i][1]))
                cur[i] = (p[0], p[1])
                weak.append((k, names[i]['name'] + ' re-found'))
        vel = 0.5 * vel + 0.5 * (cur - prev) if k else np.zeros_like(prev)
        track.append([[round(float(x), 2), round(float(y), 2)] for x, y in cur])
        prev = cur
    json.dump({ 'names': [c['name'] for c in names], 'radius': R, 'frames': track, 'fps': 14.29 },
              open(os.path.join(HERE, 'positions.json'), 'w', encoding='utf-8'))
    print(f'positions.json: {len(track)} frames; unmatched (kept in place): {len(weak)}', weak[:20])
    draw_sheet(imgs, track)


def draw_sheet(imgs, track, step=20):
    """a check sheet: every step-th frame with the tracked circles drawn in their names' colours (0 red … 8 white)"""
    from PIL import ImageDraw
    sheet = []
    cols = [(255, 60, 60), (255, 160, 0), (255, 255, 0), (0, 255, 0), (0, 255, 255), (60, 120, 255), (200, 80, 255), (255, 0, 200), (255, 255, 255)]
    for k in range(0, len(imgs), step):
        im = Image.fromarray((imgs[k] * 160).astype(np.uint8)).convert('RGB')
        dr = ImageDraw.Draw(im)
        for i, (x, y) in enumerate(track[k]):
            dr.ellipse([x - R, y - R, x + R, y + R], outline=cols[i], width=2)
            dr.text((x - 4, y - 5), str(i), fill=cols[i])
        dr.text((8, 8), f'frame {k}', fill=(255, 255, 255))
        sheet.append(im.crop((100, 60, 820, 660)).resize((360, 300)))
    W, H = sheet[0].size
    out = Image.new('RGB', (W * 5, H * ((len(sheet) + 4) // 5)))
    for n, s in enumerate(sheet):
        out.paste(s, ((n % 5) * W, (n // 5) * H))
    out.save(os.path.join(HERE, 'track-sheet.png'))


if __name__ == '__main__':
    main()
