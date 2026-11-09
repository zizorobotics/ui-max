"""Prepare the dark field of arena-3923764 for tools/trace.py: the reference's grey at full size with everything outside
the copy's dark field (and the inner stitch row along its edge) set to the field's median, so the trace reads only the
white line work on the toner. Writes measure/field.png. Run: python sketches/xerox-print/3923764-via-crucis/measure/prep.py
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '3923764-maria-lai-via-crucis-di-ulassai-1981', 'original.png')
img = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
g = img.mean(axis=2)
X0, Y0, X1, Y1 = 262, 228, 1446, 1800      # inside the dark field, clear of the inner stitch row
field = g[Y0:Y1, X0:X1]
med = float(np.median(field))
out = np.full_like(g, med)
out[Y0:Y1, X0:X1] = field
print('field median', med, 'p99.5', float(np.percentile(field, 99.5)))
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(os.path.join(HERE, 'field.png'))
