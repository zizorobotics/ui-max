"""The paper's texture: sd of luma minus a 9 px box blur, on the bare border and on the cream, reference and ours."""
import numpy as np
from PIL import Image, ImageFilter

ROOT = 'C:/Users/ASUS/Documents/Claude/UI-Design/'
REF = ROOT + 'collection/arena/procedural-aesthetics/2122734-photographic-paintings/original.jpg'
OURS = ROOT + 'sketches/chroma-field/2122734-orb-run/renders/frame_000.png'
for name, path in (('ref', REF), ('ours', OURS)):
    im = Image.open(path).convert('L')
    a = np.asarray(im).astype(np.float64)
    b = np.asarray(im.filter(ImageFilter.BoxBlur(4))).astype(np.float64)
    r = a - b
    border = r[4:22, 8:368]
    cream = r[40:62, 40:110]
    print('%-5s border sd %.2f (mean %.1f)  cream sd %.2f (mean %.1f)' % (
        name, border.std(), a[4:22, 8:368].mean(), cream.std(), a[40:62, 40:110].mean()))
