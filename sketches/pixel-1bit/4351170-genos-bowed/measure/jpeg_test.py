"""Is the reference our clean frame passed through a JPEG encoder? Encode renders/frame_000.png (grey, and RGB with
4:2:0 and 4:4:4 chroma) with libjpeg (PIL) at qualities 30-100 and compare each decode with the reference: mean
absolute error, max error, pixels equal. A quality whose decode equals the reference (or nearly) names the process.
usage: python jpeg_test.py <piece folder> (pixel-craft-2, 2026-11-09)"""
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

piece = Path(sys.argv[1]).resolve()
ROOT = next(p for p in [piece, *piece.parents] if (p / 'collection' / 'manifest.json').exists())
g = json.loads((piece / 'measure' / 'grid.json').read_text(encoding='utf-8'))
ref_img = Image.open(ROOT / g['ref'])
ref = np.asarray(ref_img.convert('L')).astype(np.float64)
ours = Image.open(piece / 'renders' / 'frame_000.png').convert('RGB')
info = {'ref_mode': ref_img.mode, 'ref_size': ref_img.size}
try:
    q = ref_img.quantization
    info['ref_quant_tables'] = {str(k): list(v)[:8] for k, v in q.items()}
except Exception as e:
    info['ref_quant_tables'] = str(e)
best = []
for mode in ('L', 'RGB444', 'RGB420'):
    for qual in range(30, 101, 2):
        buf = io.BytesIO()
        if mode == 'L':
            ours.convert('L').save(buf, 'JPEG', quality=qual)
        else:
            ours.save(buf, 'JPEG', quality=qual, subsampling=0 if mode == 'RGB444' else 2)
        dec = np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert('L')).astype(np.float64)
        d = np.abs(dec - ref)
        best.append({'mode': mode, 'quality': qual, 'mae': round(float(d.mean()) / 255, 6), 'max': int(d.max()),
                     'equal': round(float((d == 0).mean()), 4)})
try:
    from PIL import JpegImagePlugin
    info['ref_sampling'] = JpegImagePlugin.get_sampling(ref_img)
    for sub in (0, 1, 2):
        buf = io.BytesIO()
        ours.save(buf, 'JPEG', qtables=ref_img.quantization, subsampling=sub)
        dec = np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert('L')).astype(np.float64)
        d = np.abs(dec - ref)
        best.append({'mode': f'ref-tables sub{sub}', 'quality': None, 'mae': round(float(d.mean()) / 255, 6),
                     'max': int(d.max()), 'equal': round(float((d == 0).mean()), 4)})
except Exception as e:
    info['ref_tables_error'] = str(e)
best.sort(key=lambda r: r['mae'])
print(json.dumps({'info': info, 'best': best[:6], 'clean': round(float(np.abs(np.asarray(ours.convert('L')).astype(float) - ref).mean()) / 255, 6)}, indent=1))
