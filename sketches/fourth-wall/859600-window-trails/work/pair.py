# Side by side: the reference frame and this piece's captured frame (same number), optionally cropped and scaled.
# usage: python pair.py <frame> <out.png> [x y w h scale]
import sys
from PIL import Image

here = __file__.replace('\\', '/').rsplit('/', 1)[0]
f = int(sys.argv[1])
out = sys.argv[2]
ref = Image.open(f'{here}/../ref/f{f:02d}.png').convert('RGB')
cap = Image.open(f'{here}/../renders/frame_{f:03d}.png').convert('RGB')
if len(sys.argv) > 3:
    x, y, w, h, s = (int(a) for a in sys.argv[3:8])
    ref = ref.crop((x, y, x + w, y + h)).resize((w * s, h * s), Image.NEAREST)
    cap = cap.crop((x, y, x + w, y + h)).resize((w * s, h * s), Image.NEAREST)
else:
    ref = ref.resize((ref.size[0] * 2, ref.size[1] * 2), Image.LANCZOS)
    cap = cap.resize((cap.size[0] * 2, cap.size[1] * 2), Image.LANCZOS)
W, H = ref.size
sheet = Image.new('RGB', (W, 2 * H + 6), (255, 255, 0))
sheet.paste(ref, (0, 0))
sheet.paste(cap, (0, H + 6))
sheet.save(out)
print(out, sheet.size)
