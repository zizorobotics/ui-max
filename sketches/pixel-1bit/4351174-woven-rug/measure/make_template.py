"""Write the template recipes/pixel-1bit/woven-rug.json from this piece: the document as it is, plus the recipe block with
compare.py's numbers (renders/metrics.json).

usage: python make_template.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
PIECE = HERE.parent
ROOT = next(p for p in HERE.parents if (p / 'collection' / 'manifest.json').exists())

NOTE = (
    "1-bit pixel art as it reaches the collection from Instagram: the art (here 395 x 439 cells, a rug by hermippe_pixelart) "
    "exported big and shrunk by the site to 1080 x 1200, so each art pixel is 1080 / 395 by 1200 / 439 = 2.734 px and every "
    "edge a 1.6 px ramp. The pixels system draws the cells nearest at the one mean scale it takes (2.733831; under 0.15 px "
    "of drift at the far edges) and effect/pixel-upscale (kernel export, radius 1) redoes the site's shrink per axis in "
    "display values: each cell's exact area under a one-pixel tent (MAE 0.0097 against the JPEG, no pixel off by 0.25, "
    "edges 1.6 px like the JPEG's; post.blur would brighten every white-on-black edge). The rug is said as structure: a "
    "black ground; the left part (border chain, zigzags, the left figures) and the right part's top frieze drawn once and "
    "folded by mirrorY about art row 219; the right part (checker pyramids, fishbone arrows, arches, the right figures) one "
    "90-row block and three copies; what the hand changed between the halves and the copies as two run lists of breaks "
    "(93.4 % of the white is the fold and the repeat). The cells are the reference's own, read at the measured pitch "
    "(borrowed content, see source). To reuse on another upscaled pixel picture: python sketches/pixel-1bit/4351174-woven-rug/"
    "measure/pitch.py --ref arena-<id> --out <piece>/measure (the fractional pitch and phase per axis), resample.py --dir "
    "<piece>/measure --exact (the art cells), then replace the sprite's draw list (transcribe.py writes runs) and set the "
    "sprite's scale and the step's scale to the new pitch. Refuses JPEG blocks and ringing, grain and grey cells.")


def main():
    doc = json.loads((PIECE / 'piece.json').read_text())
    metrics = json.loads((PIECE / 'renders' / 'metrics.json').read_text())
    sims = {k: (v.get('sim') if isinstance(v, dict) else v) for k, v in metrics.items()}
    keep = ['overall', 'ink', 'cover', 'detail', 'scale', 'radial', 'layout', 'palette', 'fg', 'edges', 'orientation',
            'colour', 'strokes', 'grain', 'region']
    m = {k: round(float(sims[k]), 3) for k in keep if k in sims}
    tpl = {k: v for k, v in doc.items() if k not in ('ref', 'label', 'derivedFrom', 'by')}
    tpl['name'] = 'woven-rug'
    tpl['recipe'] = {
        'family': 'pixel-1bit', 'vibe': ['pixel craft', '1-bit & stipple'], 'origin': 'bot-made', 'by': 'pixel-craft-1',
        'reference': 'arena-4351174', 'note': NOTE, 'verified': '2026-11-09', 'metrics': m, 'rounds': 4, 'eye': 97,
        'derivedFrom': 'house-props-doc', 'capture': {'frames': '0'},
    }
    out = ROOT / 'recipes' / 'pixel-1bit' / 'woven-rug.json'
    out.write_text(json.dumps(tpl, indent=1))
    print(out, out.stat().st_size, json.dumps(m))


if __name__ == '__main__':
    main()
