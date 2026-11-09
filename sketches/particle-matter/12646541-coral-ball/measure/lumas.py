"""Per-frame mean luma and lit area of a gif vs a renders folder (the folder may be missing):
python lumas.py <gif> <renders-dir> <step>"""
import sys, glob, os
import numpy as np
from PIL import Image

gif, rd, step = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(gif)
ref = []
for k in range(getattr(im, 'n_frames', 1)):
    im.seek(k)
    ref.append(np.asarray(im.convert('L'), np.float32) / 255)
ours = [np.asarray(Image.open(p).convert('L'), np.float32) / 255 for p in sorted(glob.glob(os.path.join(rd, 'frame_*.png')))]
print('frame  ref-mean ours-mean   ref-lit ours-lit  (lit = share of pixels above 0.15)')
for f in range(0, len(ref), step):
    r = ref[f]
    if f < len(ours):
        o = ours[f]
        print(f'{f:4d}   {r.mean():.3f}    {o.mean():.3f}     {(r > 0.15).mean():.3f}   {(o > 0.15).mean():.3f}')
    else:
        print(f'{f:4d}   {r.mean():.3f}      -        {(r > 0.15).mean():.3f}     -')
print('all    %.3f    %s' % (np.mean([x.mean() for x in ref]), ('%.3f' % np.mean([x.mean() for x in ours])) if ours else '-'))
