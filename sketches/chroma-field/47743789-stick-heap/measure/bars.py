"""Row means near the letterbox bars: python measure/bars.py <image>"""
import sys
import numpy as np
from PIL import Image

a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float64)
m = a.mean((1, 2))
for y in list(range(36, 58)) + list(range(300, 324)):
    print(y, round(m[y], 1), np.round(a[y, ::60].mean(-1)).astype(int).tolist())
