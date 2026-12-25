# The pole's paint put under the path tracer's light: the arithmetic the page does live (site/pole.js), in numpy. One
# place for it, used by the proof (rebuild.py), by the bake's own pictures (assemble.py) and by the page's check
# (pagecheck.py), so the three cannot disagree with each other about what the page is supposed to draw.
#
# The light passes (sketch.js flat / tone 4): the pole wearing one enamel all over, as light, encoded (finish.js).
# A frame at any turn: at each pixel, the enamel the helix puts under the camera's ray at that turn picks which pass
# shows (a mix where a pixel holds more than one enamel); then the tone curve of the film's finish.

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

LUMA = np.array([0.2126, 0.7152, 0.0722])

def read(path): return np.asarray(Image.open(path).convert('RGB'), np.float64) / 255
def from_srgb(v): return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def to_srgb(x): return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)

def light(path):
    """A light pass, decoded: u = from_srgb(v), x = u / (1 − u)   (finish.js encode)."""
    u = np.minimum(from_srgb(read(path)), 0.985)
    return u / (1 - u)

def coverage(path):
    """A cut-out (sketch.js matte): coverage, written through the screen's curve."""
    return from_srgb(read(path))[..., 0]

def tone(c):
    """finish.js gloss_tone: a straight line to 0.72 of luminance, a soft shoulder above, the excess towards white."""
    c = np.maximum(c, 0); Y = c @ LUMA; knee = 0.72
    Yt = np.where(Y > knee, knee + (1 - knee) * (1 - np.exp(-(Y - knee) / (1 - knee))), Y)
    c = c * (Yt / np.maximum(Y, 1e-6))[..., None]
    m = c.max(-1)
    c2 = Yt[..., None] + (c - Yt[..., None]) * ((1 - Yt) / np.maximum(m - Yt, 1e-6))[..., None]
    return np.clip(np.where((m > 1)[..., None], c2, c), 0, 1)

def paint(W, H, live, yaw, zoom=1.0, n=6, span=0.0, looks=1):
    """Which enamel is under each pixel at this turn (degrees): shares of black, gold, ivory, from n × n looks through
    the camera onto the drum. A ray that passes beside the drum is taken where it comes nearest (the paint at the
    outline). span (degrees): the turn during the exposure, looked at `looks` moments spread over it (motion blur)."""
    P, cam = live['pole'], live['camera']
    R, D = P['radius'], cam['distance']
    ty = cam['tan'] / zoom; tx = ty * W / H
    cov = np.zeros((H, W, 3))
    for j in range(n):
        for i in range(n):
            nx = ((np.arange(W) + (i + 0.5) / n) / W * 2 - 1)[None, :] + np.zeros((H, 1))
            ny = (1 - (np.arange(H) + (j + 0.5) / n) / H * 2)[:, None] + np.zeros((1, W))
            dx, dy, dz = nx * tx, ny * ty, -1.0                   # the ray from (0, 0, D); the drum: x² + z² = R²
            A = dx * dx + dz * dz; B = 2 * D * dz; C = D * D - R * R
            t = (-B - np.sqrt(np.maximum(B * B - 4 * A * C, 0))) / (2 * A)
            x, y, z = dx * t, dy * t, D + dz * t
            aw = np.arctan2(x, z)
            for m in range(looks):
                turn = yaw + span * ((m + 0.5) / looks - 0.5)
                a = aw - np.radians(turn)                         # the model's own angle (the pose turns it by yaw)
                s = P['starts'] * a / (2 * np.pi) + y / P['period']; f = s - np.floor(s)
                gold = f < P['gold']
                across = (f - P['line'][0]) / P['line'][1]
                q = (a - across * P['lean']) * P['stitches'] / (2 * np.pi)
                ivory = (across >= 0) & (across < 1) & ((q - np.floor(q)) < P['stitch'])
                cov[..., 0] += ~gold & ~ivory; cov[..., 1] += gold; cov[..., 2] += ivory
    return cov / (n * n * looks)

def zone(drum, H, zoom=1.0):
    """Where the paint under the ray decides the picture: every pixel that holds any of the drum, and a few pixels
    past it. A collar's lip is a mirror lying against the drum: what it shows is the enamel right under it.
    (From pixels at least half drum, grown by more than a pixel: so every edge pixel is in, and a stray sample that
    found the drum through a hairline between two of a collar's triangles is not.)"""
    reach = max(2, round(0.006 * H * zoom))
    return ndi.maximum_filter((drum > 0.5).astype(np.uint8), size=2 * reach + 1) > 0

def weights(p, z, shares):
    """The enamels' weights per pixel: the paint in its zone; elsewhere (a cap, which only mirrors the drum; the wall)
    the enamels in the shares they have of the drum's surface."""
    return np.where(z[..., None], p, np.asarray(shares))

def mix(E, w): return sum(w[..., k:k + 1] * E[k] for k in range(len(E)))
def picture(E, w): return to_srgb(tone(mix(E, w)))
