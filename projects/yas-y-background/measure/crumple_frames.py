"""Exact frames from the reference video at chosen times, and a contact sheet of them (full frames, or a crop).

usage: python crumple_frames.py <video> <out-dir> <sheet.png> <t1,t2,...> [crop x,y,w,h] [cols]
Frames are written as <out-dir>/c_<t>.png (t in seconds, 2 decimals); the sheet labels each tile with its time.
"""
import os
import subprocess
import sys

from PIL import Image, ImageDraw


def main():
    video, out_dir, sheet = sys.argv[1], sys.argv[2], sys.argv[3]
    times = [float(x) for x in sys.argv[4].split(',')]
    crop = [int(v) for v in sys.argv[5].split(',')] if len(sys.argv) > 5 and sys.argv[5] != '-' else None
    cols = int(sys.argv[6]) if len(sys.argv) > 6 else 4
    os.makedirs(out_dir, exist_ok=True)
    tiles = []
    for t in times:
        path = os.path.join(out_dir, 'c_%05.2f.png' % t)
        if not os.path.exists(path):
            # accurate seek: -ss after -i decodes up to the frame
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-ss', '%.3f' % t, '-frames:v', '1', path], check=True)
        im = Image.open(path).convert('RGB')
        if crop:
            x, y, w, h = crop
            im = im.crop((x, y, x + w, y + h))
        tiles.append((t, im))
    tw, th = tiles[0][1].size
    scale = min(1.0, 1900 / (tw * cols))
    tw2, th2 = int(tw * scale), int(th * scale)
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new('RGB', (tw2 * cols, th2 * rows), (0, 0, 0))
    d = ImageDraw.Draw(out)
    for k, (t, im) in enumerate(tiles):
        x, y = (k % cols) * tw2, (k // cols) * th2
        out.paste(im.resize((tw2, th2), Image.LANCZOS), (x, y))
        d.text((x + 8, y + 6), '%.2f s' % t, fill=(255, 255, 0))
    out.save(sheet)
    print('wrote', sheet, out.size)


if __name__ == '__main__':
    main()
