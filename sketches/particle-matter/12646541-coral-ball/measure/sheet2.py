"""Side-by-side contact sheet, reference gif frames over our renders:
python sheet2.py <gif> <renders-dir> <out.png> <scale> <frame,frame,...>"""
import sys, os
from PIL import Image, ImageDraw

gif, rd, out, scale, picks = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), sys.argv[5]
im = Image.open(gif)
idx = [int(s) for s in picks.split(',')]
refs = []
for f in idx:
    im.seek(min(f, im.n_frames - 1))
    refs.append(im.convert('RGB').copy())
w, h = refs[0].size
tw, th = int(w * scale), int(h * scale)
sheet = Image.new('RGB', (len(idx) * tw, 2 * (th + 14)), (40, 40, 40))
d = ImageDraw.Draw(sheet)
for k, f in enumerate(idx):
    x = k * tw
    sheet.paste(refs[k].resize((tw, th), Image.LANCZOS), (x, 14))
    d.text((x + 3, 1), f'ref {f}', fill=(255, 255, 0))
    p = os.path.join(rd, f'frame_{f:03d}.png')
    if os.path.exists(p):
        sheet.paste(Image.open(p).convert('RGB').resize((tw, th), Image.LANCZOS), (x, th + 28))
    d.text((x + 3, th + 15), f'ours {f}', fill=(120, 255, 120))
sheet.save(out)
print('ok', len(idx))
