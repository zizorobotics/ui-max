# Extracts the reference gif's own frames into ../ref/fNN.png (full RGB, disposal applied by PIL) and prints the
# frame count, size and durations. Run from the repo root:
#   python sketches/glitch-signal/1513761-dash-fray/work/extract.py
import os
from PIL import Image, ImageSequence

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
os.makedirs(f'{here}/../ref', exist_ok=True)
src = 'collection/arena/patterns-dithering/1513761-tumblr-p0vty0tuge1s4fz4bo1-500-gif/original.gif'
im = Image.open(src)
durs = []
n = 0
for k, fr in enumerate(ImageSequence.Iterator(im)):
    durs.append(fr.info.get('duration'))
    fr.convert('RGB').save(f'{here}/../ref/f{k:02d}.png')
    n += 1
print('frames', n, 'size', im.size)
print('durations', sorted(set(durs)), 'sum ms', sum(d or 0 for d in durs))
