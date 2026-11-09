"""The poster's ink colours (the cores of each mask) and the relief's look under the lamp.
Run: python sketches/score-diagram/2601514-phobos-net/measure/colours.py
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'creative-technologies-4m3a2ffks9c',
                   '2601514-phobos-maxridge-poster-1-jpg', 'original.jpg')
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
r, g, b = img[..., 0], img[..., 1], img[..., 2]
mx = img.max(axis=2)
masks = {
    'red': (r > 170) & (g < 95) & (b < 95),
    'orange': (r > 170) & (g > 105) & (g < 200) & (b < 150) & (r - b > 70),
    'green': (g > r + 30) & (g > b + 25) & (g > 120),
    'magenta': (r > 160) & (b > 160) & (g < 120),
    'black': mx < 50,
}
for k, m in masks.items():
    core = ndi.binary_erosion(m, iterations=1)
    px = img[core] if core.sum() > 50 else img[m]
    med = np.median(px, axis=0)
    print(f'{k:8s} n {int(m.sum()):7d} median {np.round(med, 0)} hex #{int(med[0]):02x}{int(med[1]):02x}{int(med[2]):02x}')
# a crater crop, upscaled, to see where the lamp is
crop = img[1000:1300, 950:1250].astype(np.uint8)
Image.fromarray(crop).resize((600, 600), Image.LANCZOS).save(os.path.join(HERE, 'crater_crop.png'))
crop2 = img[300:600, 1500:1800].astype(np.uint8)
Image.fromarray(crop2).resize((600, 600), Image.LANCZOS).save(os.path.join(HERE, 'crater_crop2.png'))
