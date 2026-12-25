"""A labelled contact sheet of rendered frames.

usage: python sheet.py <out.png> <cols> <label:path> [<label:path> ...] [--crop x,y,w,h] [--width 1900]
"""
import sys

from PIL import Image, ImageDraw


def main():
    args = sys.argv[1:]
    crop, width = None, 1900
    if '--crop' in args:
        i = args.index('--crop'); crop = [int(v) for v in args[i + 1].split(',')]; del args[i:i + 2]
    if '--width' in args:
        i = args.index('--width'); width = int(args[i + 1]); del args[i:i + 2]
    out, cols, items = args[0], int(args[1]), args[2:]
    tiles = []
    for it in items:
        label, path = it.split(':', 1) if ':' in it and not it[1:3] == ':\\' else ('', it)
        im = Image.open(path).convert('RGB')
        if crop:
            x, y, w, h = crop
            im = im.crop((x, y, x + w, y + h))
        tiles.append((label, im))
    tw, th = tiles[0][1].size
    scale = min(1.0, width / (tw * cols))
    tw2, th2 = int(tw * scale), int(th * scale)
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (tw2 * cols, th2 * rows))
    d = ImageDraw.Draw(sheet)
    for k, (label, im) in enumerate(tiles):
        x, y = (k % cols) * tw2, (k // cols) * th2
        sheet.paste(im.resize((tw2, th2), Image.LANCZOS), (x, y))
        d.text((x + 8, y + 6), label, fill=(255, 255, 0))
    sheet.save(out)
    print('wrote', out, sheet.size)


if __name__ == '__main__':
    main()
