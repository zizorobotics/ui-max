"""Count the pixels that differ between the capture and the reference (1-bit: luma cut at 0.5)."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
ROOT = PIECE.parents[2]
REF = ROOT / 'collection/arena/1-bit-pixel-art/4351144-1bit-game-assets-amp-pixatool-by-kronbit/original.png'


def onebit(path):
    im = Image.open(path).convert('RGBA')
    a = np.asarray(im).astype(np.float32) / 255.0
    rgb = a[..., :3] * a[..., 3:4] + (1.0 - a[..., 3:4])  # transparent = white paper
    luma = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    return luma >= 0.5


def main():
    frame = PIECE / 'renders' / 'frame_000.png'
    if len(sys.argv) > 1:
        frame = Path(sys.argv[1])
    ours = onebit(frame)
    ref = onebit(REF)
    if ours.shape != ref.shape:
        print('size differs', ours.shape, ref.shape)
        return
    diff = int(np.count_nonzero(ours != ref))
    print(f'{frame.name}: {ours.shape[1]} x {ours.shape[0]}, {diff} pixels differ, ink share ours {1 - ours.mean():.4f} ref {1 - ref.mean():.4f}')


if __name__ == '__main__':
    main()
