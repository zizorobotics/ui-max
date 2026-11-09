# The reference above, this piece's capture below, both scaled to width w. usage: python pair.py <out.png> <w>
import sys
from PIL import Image

out, w = sys.argv[1], int(sys.argv[2])
ref = Image.open('collection/arena/touchdesigner-inspiration/263741-color-119b-jpg/original.jpg').convert('RGB')
cap = Image.open('sketches/glitch-signal/263741-streak-field/renders/frame_000.png').convert('RGB')
h = int(ref.size[1] * w / ref.size[0])
sheet = Image.new('RGB', (w, 2 * h + 6), (255, 255, 0))
sheet.paste(ref.resize((w, h), Image.LANCZOS), (0, 0))
sheet.paste(cap.resize((w, h), Image.LANCZOS), (0, h + 6))
sheet.save(out)
print(out, sheet.size)
