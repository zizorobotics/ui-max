# Extracts the reference gif's own frames into ../ref/fNN.png and prints the frame count, size and durations.
# Run from the repo root:  python sketches/glitch-signal/3900170-crt-swirl/work/extract.py
import os
from PIL import Image, ImageSequence

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
os.makedirs(f'{here}/../ref', exist_ok=True)
src = 'collection/arena/touchdesigner-baby/3900170-02b95c8e68ac920a64969b61065ef216-gif/original.gif'
im = Image.open(src)
durs = []
n = 0
for k, fr in enumerate(ImageSequence.Iterator(im)):
    durs.append(fr.info.get('duration'))
    fr.convert('RGB').save(f'{here}/../ref/f{k:02d}.png')
    n += 1
print('frames', n, 'size', im.size)
print('durations', sorted(set(durs)), 'sum ms', sum(d or 0 for d in durs))
