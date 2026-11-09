"""Reference against our render for arena-3923764: region means and spreads (card, band, field parts), and a
side-by-side crop. Run: python sketches/xerox-print/3923764-via-crucis/measure/regions.py [x0 y0 x1 y1 out.png]
"""
import os
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(HERE, '..', '..', '..', '..', 'collection', 'arena', 'xerographies-photostat-photocopy-xerox',
                   '3923764-maria-lai-via-crucis-di-ulassai-1981', 'original.png')
OURS = os.path.join(HERE, '..', 'renders', 'frame_000.png')
a = np.asarray(Image.open(REF).convert('RGB')).astype(np.float64)
b = np.asarray(Image.open(OURS).convert('RGB')).astype(np.float64)
boxes = {'card bl': (40, 1930, 400, 2050), 'card top': (300, 50, 1300, 120), 'card right': (1560, 300, 1680, 1700),
         'band left': (172, 600, 228, 1400), 'band bottom': (400, 1830, 1300, 1895), 'field tl': (300, 260, 650, 600),
         'field mid': (450, 1300, 700, 1700), 'field right': (1000, 250, 1400, 600), 'streak': (745, 1000, 785, 1700),
         'field bottom': (900, 1600, 1150, 1780)}
for name, (x0, y0, x1, y1) in boxes.items():
    ra, rb = a[y0:y1, x0:x1].reshape(-1, 3), b[y0:y1, x0:x1].reshape(-1, 3)
    print(f'{name:12s} ref {np.round(ra.mean(axis=0)).astype(int)} sd {ra.mean(axis=1).std():5.1f} | ours {np.round(rb.mean(axis=0)).astype(int)} sd {rb.mean(axis=1).std():5.1f}')
if len(sys.argv) > 5:
    x0, y0, x1, y1 = (int(v) for v in sys.argv[1:5])
    k = 2
    ta = Image.fromarray(a[y0:y1, x0:x1].astype(np.uint8)).resize(((x1 - x0) * k, (y1 - y0) * k), Image.NEAREST)
    tb = Image.fromarray(b[y0:y1, x0:x1].astype(np.uint8)).resize(((x1 - x0) * k, (y1 - y0) * k), Image.NEAREST)
    s = Image.new('RGB', (ta.width * 2 + 6, ta.height))
    s.paste(ta, (0, 0))
    s.paste(tb, (ta.width + 6, 0))
    s.save(os.path.join(HERE, sys.argv[5]))
