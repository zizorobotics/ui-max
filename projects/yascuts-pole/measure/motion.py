# Is the motion there, frame by frame? A still cannot say, so this reads a folder of consecutive frames
# (f0000.png …) and reports how much each differs from the one before: a frame that repeats, or a jump far
# larger than its neighbours, shows as a number.
#   python projects/yascuts-pole/measure/motion.py <dir> [fps]
import sys, os
from PIL import Image, ImageChops, ImageStat

d = sys.argv[1]
fps = float(sys.argv[2]) if len(sys.argv) > 2 else 60.0
files = sorted(f for f in os.listdir(d) if f.startswith('f') and f.endswith('.png'))
prev, diffs = None, []
for f in files:
    im = Image.open(os.path.join(d, f)).convert('RGB').resize((480, 270), Image.BILINEAR)
    if prev is not None:
        diffs.append(sum(ImageStat.Stat(ImageChops.difference(im, prev)).mean) / 3)
    prev = im
still = [i + 1 for i, v in enumerate(diffs) if v < 0.002]
print(f'{len(files)} frames, {len(files) / fps:.2f} s at {fps:g} fps')
print(f'frames that repeat the one before: {len(still)}' + (f' (first at {still[:12]})' if still else ''))
# per phase means, to see the performance in numbers (hold, snap, travel, settle, idle)
marks = [('hold', 0.0, 0.5), ('snap', 0.5, 0.9), ('travel', 0.9, 2.1), ('settle', 2.1, 3.7), ('idle', 3.7, 99)]
for name, a, b in marks:
    seg = [v for i, v in enumerate(diffs) if a <= (i + 1) / fps < b]
    if seg:
        print(f'  {name:7s} mean change {sum(seg) / len(seg):6.3f}   least {min(seg):6.3f}   most {max(seg):6.3f}   ({len(seg)} frames)')
# the largest single steps: a hitch would stand far above its neighbours
order = sorted(range(len(diffs)), key=lambda i: -diffs[i])[:6]
print('  largest steps: ' + ', '.join(f'frame {i + 1} ({(i + 1) / fps:.2f} s): {diffs[i]:.2f}' for i in order))
rough = [i + 1 for i in range(1, len(diffs) - 1) if diffs[i] > 3 * max(diffs[i - 1], diffs[i + 1], 0.02)]
print(f'  steps more than three times both neighbours: {len(rough)}' + (f' at frames {rough[:12]}' if rough else ''))
