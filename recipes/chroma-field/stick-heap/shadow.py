"""The title's shadow on the white ground: the grey around the letters of 'Creative' (x 104-205), where no stick lies.
Prints, per row across the word, the darkest grey and how far from a letter it reaches."""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

day = sys.argv[1] if len(sys.argv) > 1 else '47743793-open-lecture-creative-coding-2020-day-3'
a = np.asarray(Image.open('C:/Users/ASUS/Documents/Claude/UI-Design/collection/arena/powered-by-p5-js/'
                          + day + '/preview.jpg').convert('RGB')).astype(float)
sub = a[262:304, 100:210]
L = sub.mean(-1)
sat = sub.max(-1) - sub.min(-1)
neutral = sat < 18
print('neutral share', neutral.mean())
# letters: the whitest neutral pixels inside the cap band; shadow: neutral pixels darker than the ground (255)
letters = (L > 250) & neutral
band = np.zeros_like(letters)
band[10:35] = True
letters &= band
d = distance_transform_edt(~letters)
for k in range(0, 7):
    m = neutral & (d > k - 0.5) & (d <= k + 0.5)
    if m.sum():
        print('distance %d px: mean grey %.1f (n %d)' % (k, L[m].mean(), m.sum()))
print('far (> 8 px):', L[neutral & (d > 8)].mean())
