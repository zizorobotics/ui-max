"""Contact sheet of chosen gif frames: python sheet.py <gif> <out.png> <cols> <scale> <frame,frame,...>"""
import sys
from PIL import Image, ImageDraw

gif, out, cols, scale, picks = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
im = Image.open(gif)
frames = []
i = 0
try:
    while True:
        im.seek(i)
        frames.append(im.convert('RGB').copy())
        i += 1
except EOFError:
    pass
idx = [int(s) for s in picks.split(',')]
w, h = frames[0].size
tw, th = int(w * scale), int(h * scale)
rows = (len(idx) + cols - 1) // cols
sheet = Image.new('RGB', (cols * tw, rows * (th + 14)), (40, 40, 40))
d = ImageDraw.Draw(sheet)
for k, f in enumerate(idx):
    f = min(f, len(frames) - 1)
    x, y = (k % cols) * tw, (k // cols) * (th + 14)
    sheet.paste(frames[f].resize((tw, th), Image.LANCZOS), (x, y + 14))
    d.text((x + 3, y + 1), f'frame {f} / {len(frames)}', fill=(255, 255, 0))
sheet.save(out)
print(len(frames), 'frames', w, h)
